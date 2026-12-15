const path=require('node:path'),vm=require('node:vm'),fs=require('node:fs')
const out=(process.env.PAC_ROOT||'D:/AnimalCatcher')+'/v120-stage4.3-final/'
for(const file of ['index.html','gallery.css','review.html','screens.html','quality.html','review.css','gallery.js','review.js']){
  fs.copyFileSync(path.join(__dirname,file),out+(file.endsWith('.js')?'app/':'')+file)
}
const env={}
vm.runInNewContext(fs.readFileSync(out+'app/fixtures.js','utf8'),env)
const save=env.GalleryFixtures.find(x=>x.id==='all').save
fs.writeFileSync(out+'app/initial.js','if(parent===window)window.albumInitial='+JSON.stringify({version:2,player:{unlocked:save.player.unlocked}})+'\n')
