// Isolated test-only PostgreSQL transport. Never used by the application.
const {PGlite}=require('@electric-sql/pglite');
const db=new PGlite();
process.on('message',async({id,method,args})=>{
 try{const value=await db[method](...args);process.send({id,value});if(method==='close')process.disconnect();}
 catch(error){process.send({id,error:String(error?.message||error)});}
});
process.on('disconnect',()=>process.exit(0));
