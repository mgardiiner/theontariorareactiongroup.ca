<template>
  <StoryListing collection-key="finding-my-voice" />
</template>

<script setup>
// This static route sits beside /stories/[slug]. Nuxt matches static segments
// first, so no patient story may use the slug "finding-my-voice".
definePageMeta({ layout: 'default' })
</script>
