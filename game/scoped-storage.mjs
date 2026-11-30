// Reuse the original audio/tool storage format in a separate campaign namespace.
// Numeric historical progress is never mapped to stable operating level IDs.
export function campaignStorage(raw,temporary,official,internal=false){
 const keyFor=key=>official&&['captureSound','captureHomeMusic','captureVibration','animalCatcherToolsV019'].includes(key)?(internal?'animal-catcher-internal:':'animal-catcher-operations:')+key:null;
 return {
  getItem(key){const scoped=keyFor(key);return scoped?raw.getItem(scoped):temporary.getItem(key);},
  setItem(key,value){const scoped=keyFor(key);if(scoped)raw.setItem(scoped,value);else temporary.setItem(key,value);},
  removeItem(key){const scoped=keyFor(key);if(scoped)raw.removeItem(scoped);else temporary.removeItem(key);}
 };
}
