import express, { type ErrorRequestHandler } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { randomUUID } from 'node:crypto';
export const app = express();
app.disable('x-powered-by');
app.use((_req,res,next)=>{res.setHeader('X-Request-ID',randomUUID());next();});
app.use(helmet(),cors({origin:process.env.FRONTEND_ORIGIN ?? 'http://localhost:3000'}),express.json({limit:'64kb'}));
app.get('/health',(_req,res)=>{res.json({status:'healthy',service:'fincore-api',mode:'simulation'});});
app.get('/ready',(_req,res)=>{res.json({status:'ready',scope:'process-only',dependencies:[]});});
app.get('/api/v1',(_req,res)=>{res.json({success:true,data:{name:'FinCore',version:'0.1.0',mode:'simulation',phase:1}});});
app.use((_req,res)=>{res.status(404).json({success:false,error:{code:'NOT_FOUND',message:'Route not found'},requestId:res.getHeader('X-Request-ID')});});
const errors: ErrorRequestHandler = (err,_req,res,_next)=>{
 const status=err.status===400?400:err.status===413?413:500;
 res.status(status).json({success:false,error:{code:status===400?'INVALID_JSON':status===413?'PAYLOAD_TOO_LARGE':'INTERNAL_ERROR',message:status===400?'Invalid JSON':status===413?'Payload too large':'Unexpected server error'},requestId:res.getHeader('X-Request-ID')});
};
app.use(errors);
