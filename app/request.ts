export class InputError extends Error {
 status:number
 constructor(status:number){super('Invalid request');this.status=status}
}

// Count wire bytes before retaining or decoding them, including chunked uploads.
export async function readObject(req:Request,max:number){
 if(Number(req.headers.get('content-length'))>max){
  await req.body?.cancel().catch(()=>{})
  throw new InputError(413)
 }
 const reader=req.body?.getReader(),chunks:Uint8Array[]=[]
 let size=0
 if(reader)try{
  while(true){
   const {done,value}=await reader.read()
   if(done)break
   size+=value.byteLength
   if(size>max){await reader.cancel().catch(()=>{});throw new InputError(413)}
   chunks.push(value)
  }
 }finally{reader.releaseLock()}
 const bytes=new Uint8Array(size)
 let offset=0
 for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength}
 try{
  const value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error()
  return value
 }catch{throw new InputError(400)}
}
