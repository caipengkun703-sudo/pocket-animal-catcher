import {filesForBondEdition} from '../visible-bonds/content.mjs';
import {readDiagonalEntries} from './release-entries.mjs';

export async function diagonalPlayerFiles(){
  return filesForBondEdition(await readDiagonalEntries(),2620102);
}
