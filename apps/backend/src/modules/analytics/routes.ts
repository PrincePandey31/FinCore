import { Router,type Request } from 'express';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { PrismaClient } from '../../generated/prisma/client.js';
import type { IdentityConfig } from '../identity/crypto.js';
import { rateLimit,IdentityError } from '../identity/service.js';
import { AnalyticsError,operations,requestAnalytics,readAnalyticsJson,boundedChunks } from './client.js';

export function createAnalyticsRouter(db:PrismaClient,c:IdentityConfig,authenticate:(req:Request)=>Promise<{userId:string}>) {
  const router=Router();
  for (const operation of operations) {
    router.post('/analytics/'+operation,async(req,res,next)=>{
      const actor=await authenticate(req);
      await rateLimit(db,c,'analytics-user',actor.userId,60);
      const controller=new AbortController();
      const timer=setTimeout(()=>controller.abort(),10000);
      const close=()=>{if(!res.writableFinished) controller.abort();};
      res.once('close',close);
      try {
        const result=await requestAnalytics(operation,req.body,controller.signal);
        res.setHeader('Cache-Control','no-store');
        if (operation==='amortization') {
          res.type('application/x-ndjson');
          await pipeline(Readable.from(boundedChunks(result),{objectMode:false}),res,{signal:controller.signal});
        } else {
          res.json(await readAnalyticsJson(result));
        }
      } catch (err) {
        if(res.headersSent || res.destroyed) {if(!res.destroyed) res.destroy();return;}
        if(controller.signal.aborted) {next(new IdentityError(503,'ANALYTICS_TIMEOUT','Financial calculation service timed out'));return;}
        if(err instanceof AnalyticsError) {next(new IdentityError(err.status,err.code,err.message));return;}
        next(new IdentityError(502,'ANALYTICS_RESPONSE_INVALID','Financial calculation service returned an invalid response'));
      } finally {
        clearTimeout(timer);
        res.off('close',close);
        controller.abort();
      }
    });
  }
  return router;
}
