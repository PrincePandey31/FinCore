import 'dotenv/config';
import { app } from './app.js';
const port=Number(process.env.PORT ?? 5000);
if(!Number.isInteger(port)||port<1||port>65535) throw new Error('Invalid PORT');
const server=app.listen(port,()=>console.log(JSON.stringify({event:'started',service:'fincore-api',port})));
for(const signal of ['SIGINT','SIGTERM'] as const) process.once(signal,()=>{server.close(()=>process.exit(0));setTimeout(()=>process.exit(1),10000).unref();});
