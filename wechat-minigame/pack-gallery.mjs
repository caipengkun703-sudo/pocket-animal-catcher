import {readFile} from 'node:fs/promises';
import init,{optimise} from '@jsquash/oxipng/codec/pkg/squoosh_oxipng.js';

let ready;
/** Offline, build-only PNG recompression. Preserve RGB under transparent pixels too. */
export async function packGalleryPng(bytes){
  ready??=readFile(new URL(import.meta.resolve('@jsquash/oxipng/codec/pkg/squoosh_oxipng_bg.wasm'))).then(wasm=>init(wasm));
  await ready;
  const packed=Buffer.from(optimise(bytes,2,false,false));
  return packed.length<bytes.length?packed:bytes;
}
