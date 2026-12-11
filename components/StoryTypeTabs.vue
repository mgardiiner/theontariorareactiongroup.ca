<template>
  <nav v-if="types.length > 1" class="type-tabs" aria-label="Story type">
    <NuxtLink
      v-for="t in types"
      :key="t.key"
      :to="t.base"
      class="type-tab"
      :class="{ on: t.key === active }"
      :aria-current="t.key === active ? 'page' : undefined"
    >{{ t.label }}</NuxtLink>
  </nav>
</template>

<script setup>
// Real links, not buttons with state: the site is prerendered by crawling
// hrefs, so a JS-only toggle would leave the other collection unbuilt.
defineProps({
  active: { type: String, required: true },
})

const types = useStoryTypes()
</script>

<style scoped>
.type-tabs {
  display: flex;
  gap: 4px;
  border-bottom: 1px solid var(--line);
  margin-bottom: 28px;
  /* Deliberately NOT a scroll container. The active tab's underline sits at
     bottom:-1px so it covers the border, which counts as 1px of vertical
     overflow — with overflow:auto that drew a scrollbar across the tabs.
     Extra tabs wrap to a second line instead of scrolling. */
  flex-wrap: wrap;
}
.type-tab {
  position: relative;
  padding: 12px 20px;
  font-family: var(--serif);
  font-size: 19px;
  font-weight: 500;
  letter-spacing: -0.01em;
  color: var(--muted);
  text-decoration: none;
  white-space: nowrap;
  transition: color .15s ease;
}
.type-tab::after {
  content: '';
  position: absolute;
  left: 20px;
  right: 20px;
  bottom: -1px;
  height: 2px;
  background: transparent;
  transition: background .15s ease;
}
.type-tab:hover { color: var(--primary); }
.type-tab.on { color: var(--primary); }
.type-tab.on::after { background: var(--primary); }

@media (max-width: 600px) {
  .type-tab { font-size: 17px; padding: 11px 14px; }
  .type-tab::after { left: 14px; right: 14px; }
}
</style>
