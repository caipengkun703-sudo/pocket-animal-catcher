// Official scan-to-preview only. The release/upload command is deliberately absent.
import {readFile, writeFile, mkdir, stat, rename, mkdtemp, rm, rmdir} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {verifyCandidateReceipt} from './verify-preview.mjs';

const friendRankingProbe=process.argv.includes('--friend-ranking-probe');
const friendRankingReview=process.argv.includes('--friend-ranking-review');
const root=fileURLToPath(new URL('./',import.meta.url)), test=process.argv.includes('--test-ads'),clubAudioCheck=process.argv.includes('--club-audio'),homePerf=process.argv.includes('--home-perf'),zooStage2=process.argv.includes('--zoo-stage2-review'),dist=join(root,friendRankingReview?'dist-friend-ranking-review':friendRankingProbe?'dist-ranking-probe':zooStage2?'dist-zoo-stage2-review':homePerf?'dist-home-perf':clubAudioCheck?'dist-club-audio':test?'dist-test':'dist');
const config=JSON.parse(await readFile(join(dist,'project.config.json'),'utf8'));
if (config.compileType!=='game'||!/^wx[0-9a-f]{16}$/.test(config.appid??'')) throw Error('请填写本地小游戏 AppID 并重新构建。');
if(process.platform!=='win32') throw Error('此预览命令适用于 Windows 微信开发者工具。');
const cli=process.argv.slice(2).find(arg=>!arg.startsWith('--'))||process.env.WECHAT_DEVTOOLS_CLI;
const folder=join(root,friendRankingReview?'preview-friend-ranking-local':friendRankingProbe?'preview-ranking-probe-local':zooStage2?'preview-zoo-stage2-local':homePerf?'preview-home-perf-local':clubAudioCheck?'preview-club-audio-local':test?'preview-test-local':'preview-local');
await mkdir(folder,{recursive:true});
const work=await mkdtemp(join(folder,'issued-'));
const raw=join(work,'qr'),info=join(work,'info.json');
try{
  // Call the installed .bat with separate PowerShell arguments. Paths travel as data.
  const command=[
    "$ErrorActionPreference='Stop'",
    "$tool=$env:AC_PREVIEW_CLI",
    "if(-not $tool){$ws=New-Object -ComObject WScript.Shell; $roots=@([Environment]::GetFolderPath('CommonPrograms'),[Environment]::GetFolderPath('Programs')); foreach($s in (Get-ChildItem -Path $roots -File -Recurse -Filter '*.lnk' -ErrorAction SilentlyContinue)){ $exe=$ws.CreateShortcut($s.FullName).TargetPath; if($exe -and (Split-Path $exe -Leaf) -eq '微信开发者工具.exe'){ $candidate=Join-Path (Split-Path $exe) 'cli.bat'; if(Test-Path -LiteralPath $candidate){$tool=$candidate; break} } }}",
    "if(-not $tool -or -not (Test-Path -LiteralPath $tool)){ throw '请指定微信开发者工具 cli.bat 路径。' }",
    "& $tool preview --project $env:AC_PREVIEW_DIST --qr-format image --qr-output $env:AC_PREVIEW_QR --info-output $env:AC_PREVIEW_RECEIPT --lang zh",
    "exit $LASTEXITCODE"
  ].join('\n');
  const result=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',command],{stdio:'inherit',env:{...process.env,AC_PREVIEW_CLI:cli??'',AC_PREVIEW_DIST:dist,AC_PREVIEW_QR:raw,AC_PREVIEW_RECEIPT:info}});
  if(result.status!==0 || !(await stat(raw).catch(()=>null))?.size)throw Error('微信未签发新的预览码，请检查开发者工具的登录、服务端口和项目权限。');
  const bytes=await readFile(raw);
  const ext=bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a'?'png':bytes.subarray(0,3).toString('hex')==='ffd8ff'?'jpg':null;
  const receipt=JSON.parse(await readFile(info,'utf8'));
  if(!ext||!(receipt.size?.total>0))throw Error('预览响应缺少有效图片或包体信息。');
  await verifyCandidateReceipt(info,dist);
  const image=join(folder,'animal-catcher-preview.'+ext);
  await rename(raw,image);await rename(info,join(folder,'preview-info.json'));
  await writeFile(join(folder,'latest.txt'),image+'\n');
  console.log(image);
}finally{
  await Promise.all([raw,info].map(file=>rm(file,{force:true})));
  await rmdir(work);
}
