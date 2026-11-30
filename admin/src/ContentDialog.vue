<script setup lang="ts">
import { ref, onMounted } from 'vue';
defineProps<{title:string;busy?:boolean;wide?:boolean}>();
const emit=defineEmits<{close:[]}>();
const el=ref<HTMLDialogElement>();
onMounted(()=>el.value?.showModal());
</script>
<template>
  <dialog ref="el" class="content-dialog" :class="{wide}" :aria-label="title" @cancel.prevent="!busy && emit('close')">
    <header class="dialog-heading"><h2>{{ title }}</h2><button type="button" class="close-dialog" aria-label="关闭面板" :disabled="busy" @click="emit('close')">×</button></header>
    <div class="dialog-content"><slot/></div>
  </dialog>
</template>
