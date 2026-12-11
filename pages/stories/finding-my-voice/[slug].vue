<template>
  <StoryArticle collection-key="finding-my-voice" :slug="String(route.params.slug)" />
</template>

<script setup>
definePageMeta({ layout: 'default' })

const route = useRoute()
</script>
