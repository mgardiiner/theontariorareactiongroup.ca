<template>
  <StoryArticle collection-key="stories" :slug="String(route.params.slug)" />
</template>

<script setup>
definePageMeta({ layout: 'default' })

const route = useRoute()
</script>
