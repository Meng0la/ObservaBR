import {database} from '../../packages/database/index.ts'
import {app} from './app.ts'
import {runStorageShadow} from './storage-shadow.ts'
import {createStorageCache} from './storage-cache.ts'
import {createHistoryCanary} from './storage-history.ts'
import {createExpenseDetailReader} from './storage-expense-detail.ts'
import {createReadReplica} from './storage-failover.ts'
import {loadBatch} from './storage-ingest.ts'
const pool=database()
const replica=createReadReplica()
const expenseDetail=createExpenseDetailReader()
const history=createHistoryCanary()
// Publish only a complete, reviewed batch. Loading once keeps R2 off the HTTP request path.
const ingest=process.env.R2_EXPENSE_BATCH_PIN?await loadBatch(process.env).catch(()=>null):undefined
const server=await app(pool,history.lookup,expenseDetail.lookup,replica.read,ingest)
if(ingest===null)server.log.warn('R2_EXPENSE_BATCH_UNAVAILABLE')
if(ingest)server.log.info(ingest.stats,'R2_EXPENSE_BATCH_READY')
const cache=createStorageCache(server.log,process.env,pool)
server.addHook('onClose',()=>history.close())
server.addHook('onClose',()=>cache.close())
server.addHook('onClose',()=>expenseDetail.close())
server.addHook('onClose',()=>replica.close())
server.addHook('onClose',()=>pool.end())
process.once('SIGTERM',()=>void server.close())
process.once('SIGINT',()=>void server.close())
await server.listen({host:'0.0.0.0',port:Number(process.env.PORT||3000)})

// Disabled by default; no public trigger or change to response sources.
void runStorageShadow(server.log)

cache.start()
history.start(server.log)
expenseDetail.start(server.log)

replica.start(server.log)
