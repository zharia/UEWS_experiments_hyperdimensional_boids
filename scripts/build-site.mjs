import {cp,mkdir,readdir,rm} from 'node:fs/promises';
import {spawn} from 'node:child_process';
function run(command,args){return new Promise((resolve,reject)=>{const child=spawn(command,args,{stdio:'inherit',shell:process.platform==='win32'});child.on('error',reject);child.on('exit',code=>code===0?resolve():reject(new Error(command+' exited with code '+code)));});}
await rm('dist',{recursive:true,force:true});await rm('site-dist',{recursive:true,force:true});await mkdir('dist/simulation',{recursive:true});
await run('npx',['vite','build','--outDir','dist/simulation']);
await run('npx',['astro','build']);
for(const name of await readdir('site-dist')) await cp('site-dist/'+name,'dist/'+name,{recursive:true});
await rm('site-dist',{recursive:true,force:true});
