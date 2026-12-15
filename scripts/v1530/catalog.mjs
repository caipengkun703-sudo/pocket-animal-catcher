// Emit one constructor per object shape, not 210 copies of all the field names.
// Each call returns its own objects, especially the mutable lazy queue and board.
// There is no dynamic evaluation in the game and no protocol/schema change.
import assert from 'node:assert/strict'

export async function compactCatalog(stages){
  const defs=[], byShape=new Map()
  function entry(value){
    if(!value || typeof value!=='object' || Array.isArray(value))return JSON.stringify(value)
    const keys=Object.keys(value)
    assert(!keys.includes('__proto__'))
    const shape=JSON.stringify(keys)
    if(!byShape.has(shape)){
      const name='c'+defs.length
      const args=keys.map((_,i)=>'p'+i)
      const fields=keys.map((k,i)=>JSON.stringify(k)+':'+args[i])
      defs.push('function '+name+'('+args+'){return {'+fields+'}}')
      byShape.set(shape,name)
    }
    return byShape.get(shape)+'('+keys.map(k=>entry(value[k])).join(',')+')'
  }
  const rows=stages.map(entry)
  const code=defs.join('\n')+'\nexport default [\n'+rows.join(',\n')+'\n]\n'
  const check=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'))
  assert.deepEqual(check.default,JSON.parse(JSON.stringify(stages)))
  assert.equal(JSON.stringify(check.default),JSON.stringify(stages))
  return code
}
