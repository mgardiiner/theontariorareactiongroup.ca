<template>
  <!-- One paragraph of plain text with its web addresses made clickable. Text stays
       escaped (no v-html); links open in a new tab, like the site's other external links. -->
  <template v-for="(part, i) in parts" :key="i">
    <a v-if="part.href" :href="part.href" class="linked-text" target="_blank" rel="noopener">{{ part.text }}</a>
    <template v-else>{{ part.text }}</template>
  </template>
</template>

<script setup lang="ts">
import { linkify } from '~/utils/paragraphs'

const props = defineProps<{ text: string }>()
const parts = computed(() => linkify(props.text))
</script>

<style scoped>
/* The global reset makes links look like plain text, so mark these clearly. A long
   address has no spaces to wrap at, so let it break anywhere on narrow screens. */
.linked-text {
  color: var(--primary);
  text-decoration: underline;
  text-underline-offset: 2px;
  overflow-wrap: anywhere;
}
.linked-text:hover {
  text-decoration-thickness: 2px;
}
</style>
