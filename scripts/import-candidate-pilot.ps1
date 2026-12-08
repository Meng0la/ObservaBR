param(
  [Parameter(Mandatory)][string]$InputDirectory,
  [Parameter(Mandatory)][string]$Output,
  [Parameter(Mandatory)][datetime]$CollectedAt
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$root = (Resolve-Path -LiteralPath $InputDirectory).Path
$official = 'https://cdn.tse.jus.br/estatistica/sead/odsele'
$encoding = [Text.Encoding]::GetEncoding(1252)

function Read-Range($url, $range, $limit) {
  $file = Join-Path $root 'candidate-range.bin'
  $status = curl.exe -fsS --ssl-revoke-best-effort --max-time 60 --max-filesize $limit -r $range -o $file -w '%{http_code}' $url
  if ($LASTEXITCODE -ne 0 -or $status -ne '206') { throw 'O TSE não retornou o intervalo solicitado' }
  return ,([IO.File]::ReadAllBytes($file))
}

function Read-Results($year) {
  $url = "$official/votacao_candidato_munzona/votacao_candidato_munzona_$year.zip"
  $entry = "votacao_candidato_munzona_${year}_DF.csv"
  $tail = Read-Range $url '-65536' 65536
  $end = $tail.Length - 22
  while ($end -ge 0 -and ([BitConverter]::ToUInt32($tail,$end) -ne 0x06054b50 -or
    $end+22+[BitConverter]::ToUInt16($tail,$end+20) -ne $tail.Length)) { $end-- }
  if ($end -lt 0) { throw 'Diretório ZIP não encontrado' }
  $size = [BitConverter]::ToUInt32($tail,$end+12)
  $offset = [BitConverter]::ToUInt32($tail,$end+16)
  if (!$size -or $size -gt 65536) { throw 'Diretório ZIP acima do limite' }
  $central = Read-Range $url "$offset-$($offset+$size-1)" $size
  for ($p=0; $p+46 -le $central.Length;) {
    if ([BitConverter]::ToUInt32($central,$p) -ne 0x02014b50) { throw 'Entrada inválida no diretório ZIP' }
    $nameLen = [BitConverter]::ToUInt16($central,$p+28)
    $extraLen = [BitConverter]::ToUInt16($central,$p+30)
    $commentLen = [BitConverter]::ToUInt16($central,$p+32)
    if ($encoding.GetString($central,$p+46,$nameLen) -eq $entry) {
      $compressed = [BitConverter]::ToUInt32($central,$p+20)
      $rawSize = [BitConverter]::ToUInt32($central,$p+24)
      $at = [BitConverter]::ToUInt32($central,$p+42)
      if ([BitConverter]::ToUInt16($central,$p+10) -ne 8 -or $compressed -gt 16000000 -or $rawSize -gt 32000000) { throw 'Entrada do DF fora do limite ou formato esperado' }
      $header = Read-Range $url "$at-$($at+29)" 30
      if ($header.Length -ne 30 -or [BitConverter]::ToUInt32($header,0) -ne 0x04034b50) { throw 'Cabeçalho ZIP inválido' }
      $start = $at+30+[BitConverter]::ToUInt16($header,26)+[BitConverter]::ToUInt16($header,28)
      $packed = Read-Range $url "$start-$($start+$compressed-1)" $compressed
      if ($packed.Length -ne $compressed) { throw 'Entrada ZIP truncada' }
      $source = [IO.MemoryStream]::new($packed)
      $inflater = [IO.Compression.DeflateStream]::new($source,[IO.Compression.CompressionMode]::Decompress)
      $raw = [byte[]]::new($rawSize)
      try {
        $read = 0
        while ($read -lt $raw.Length) {
          $n = $inflater.Read($raw,$read,$raw.Length-$read)
          if (!$n) { throw 'Entrada ZIP truncada' }
          $read += $n
        }
        if ($inflater.ReadByte() -ne -1) { throw 'Entrada ZIP acima do tamanho declarado' }
      } finally { $inflater.Dispose(); $source.Dispose() }
      return @{source = (Describe $url $entry $raw); rows = @($encoding.GetString($raw) | ConvertFrom-Csv -Delimiter ';')}
    }
    $p += 46+$nameLen+$extraLen+$commentLen
  }
  throw "Entrada DF não encontrada para $year"
}

function Describe($url, $entry, [byte[]]$bytes) {
  $sha = [Security.Cryptography.SHA256]::Create()
  try { $hash = [BitConverter]::ToString($sha.ComputeHash($bytes)).Replace('-','').ToLowerInvariant() }
  finally { $sha.Dispose() }
  return [ordered]@{url=$url;entry=$entry;sha256=$hash}
}

function Read-Candidates($year) {
  $name = "consulta_cand_$year.zip"
  $zip = [IO.Compression.ZipFile]::OpenRead((Join-Path $root $name))
  $entry = "consulta_cand_${year}_DF.csv"
  try {
    $member = $zip.GetEntry($entry)
    if (!$member -or $member.Length -gt 2000000) { throw 'Arquivo de candidaturas fora do limite' }
    $data = [IO.MemoryStream]::new()
    $stream = $member.Open()
    try { $stream.CopyTo($data); $raw = $data.ToArray() } finally { $stream.Dispose(); $data.Dispose() }
  } finally { $zip.Dispose() }
  return @{source=(Describe "$official/consulta_cand/$name" $entry $raw);rows=@(
    $encoding.GetString($raw) | ConvertFrom-Csv -Delimiter ';' | Where-Object {
      $_.SG_UF -eq 'DF' -and $_.CD_CARGO -eq '6' -and $_.NR_TURNO -eq '1' -and $_.ANO_ELEICAO -eq $year
    }) }
}

function Totals($rows) {
  $votes = @{}
  $keys = @{}
  foreach ($row in $rows) {
    if ($row.SG_UF -ne 'DF' -or $row.CD_CARGO -ne '6' -or $row.NR_TURNO -ne '1') { continue }
    $field = if ($row.PSObject.Properties['QT_VOTOS_NOMINAIS_VALIDOS']) {'QT_VOTOS_NOMINAIS_VALIDOS'} else {'QT_VOTOS_NOMINAIS'}
    $id = $row.SQ_CANDIDATO
    if ($id -notmatch '^[1-9]\d{0,13}$') { continue }
    $key = "$id/$($row.CD_MUNICIPIO)/$($row.NR_ZONA)"
    if ($keys.ContainsKey($key) -or $row.$field -notmatch '^\d+$') { throw 'Totalização ambígua ou inválida' }
    $keys[$key] = $true
    $votes[$id] = [long]$votes[$id] + [long]$row.$field
  }
  if (!$votes.Count) { throw 'Nenhuma totalização do DF localizada' }
  return $votes
}

function Project($row, $totals) {
  $id = $row.SQ_CANDIDATO
  return [ordered]@{
    id=$id; year=[int]$row.ANO_ELEICAO; number=$row.NR_CANDIDATO; name=$row.NM_URNA_CANDIDATO; party=$row.SG_PARTIDO
    registration=$row.DS_SITUACAO_CANDIDATURA
    result=$(if ($row.DS_SIT_TOT_TURNO -and !$row.DS_SIT_TOT_TURNO.StartsWith('#')) {$row.DS_SIT_TOT_TURNO})
    votes=$totals[$id]
  }
}

function Identity-Key($row) {
  if ($row.DT_NASCIMENTO -notmatch '^\d{2}/\d{2}/\d{4}$' -or !$row.NM_CANDIDATO) { return }
  $name = ($row.NM_CANDIDATO.Normalize([Text.NormalizationForm]::FormD) -replace '\p{Mn}','' -replace '\s+',' ').Trim().ToUpperInvariant()
  return "$name|$($row.DT_NASCIMENTO)"
}

$current = Read-Candidates 2022
$previous = Read-Candidates 2018
$result2022 = Read-Results 2022
$result2018 = Read-Results 2018
$totals2022 = Totals $result2022.rows
$totals2018 = Totals $result2018.rows
$profiles = @{}
$currentIdentity = @{}
foreach($row in $current.rows) {
  $key = Identity-Key $row
  if ($key) { $currentIdentity[$key] = 1 + [int]$currentIdentity[$key] }
}
foreach ($row in $current.rows) {
  $record = Project $row $totals2022
  if ($record.id -notmatch '^[1-9]\d{0,13}$' -or $profiles.ContainsKey($record.id)) { throw 'Identificador de candidatura duplicado ou inválido' }
  $key = Identity-Key $row
  $older = @(if ($key -and $currentIdentity[$key] -eq 1) {
    $previous.rows | Where-Object { (Identity-Key $_) -ceq $key }
  })
  $record.history = @($(if ($older.Count -eq 1) { Project $older[0] $totals2018 }))
  $profiles[$record.id] = $record
}

$payload = [ordered]@{
  version=1; scope='DF'; office='Deputado federal'; year=2022
  collectedAt=$CollectedAt.ToString('yyyy-MM-dd')
  sources=@(
    @{year=2022;kind='candidates';file=$current.source},
    @{year=2022;kind='results';file=$result2022.source},
    @{year=2018;kind='candidates';file=$previous.source},
    @{year=2018;kind='results';file=$result2018.source}
  )
  candidates=@($profiles.Values | Sort-Object @{Expression={-$_.votes}},number)
}
$path = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Output)
[IO.File]::WriteAllText($path, (($payload | ConvertTo-Json -Depth 8 -Compress) + [Environment]::NewLine), [Text.UTF8Encoding]::new($false))
Write-Output "Candidaturas projetadas: $($profiles.Count)"
