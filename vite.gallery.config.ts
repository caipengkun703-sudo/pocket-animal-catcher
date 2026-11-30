import {defineConfig} from 'vite';
import {createPlayerConfig} from './vite.player.config';
import {galleryContentFiles} from './scripts/cartoon-gallery/content.mjs';

export default defineConfig(createPlayerConfig('gallery',galleryContentFiles));