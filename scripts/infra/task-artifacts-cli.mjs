// PowerShell 等跨语言入口沿用同一个产物 owner，不另写一套保留策略。
import process from 'node:process';
import { sweepIdleSourceSlots } from './e2e-runtime-source-snapshot.mjs';
import path from 'node:path';
import { startTaskArtifacts, finishTaskArtifacts, sweepRegisteredArtifacts } from './pw-retention.mjs';

const [op,root,directory,code]=process.argv.slice(2);
if(!root)throw new Error('需要明确项目根目录');
process.chdir(path.resolve(root));
const warnings=[];
console.warn=(...items)=>warnings.push(items.map(String).join(' '));
if(op==='begin')console.log(JSON.stringify({directory:startTaskArtifacts({ownerPid:process.ppid}).dir,warnings}));
else if(op==='close') {
    if(!Number.isInteger(Number(code)))throw new Error('需要真实整数退出码');
    finishTaskArtifacts(directory,Number(code));
    console.log(JSON.stringify({closed:warnings.length===0,warnings}));
}
else if(op==='sweep') {const sessions=sweepRegisteredArtifacts();
    const slots=await sweepIdleSourceSlots();
    console.log(JSON.stringify({status:'swept',sessions,slots,warnings}));}
else throw new Error('begin ROOT | close ROOT DIRECTORY EXIT_CODE | sweep ROOT');
