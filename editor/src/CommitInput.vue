<script setup lang="ts">
import {nextTick,ref,watch} from 'vue';
const props=defineProps<{value:string|number}>();
const emit=defineEmits<{commit:[event:Event]}>();
const text=ref(String(props.value)),focused=ref(false);
// Saving indicators may rerender the parent while a user is still typing.
// Keep the input buffer until blur/Enter; only then validate and commit it.
watch(()=>props.value,value=>{if(!focused.value)text.value=String(value);});
async function commit(event:Event){focused.value=false;if(text.value!==String(props.value))emit('commit',event);await nextTick();text.value=String(props.value);}
</script>
<template>
 <input :value="text" @focus="focused=true" @input="text=($event.target as HTMLInputElement).value" @blur="commit" @keydown.enter="($event.target as HTMLInputElement).blur()" />
</template>
