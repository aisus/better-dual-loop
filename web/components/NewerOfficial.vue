<script setup lang="ts">
// While a port to a newer official firmware is underway: what still works. Shown on every page when
// release.json names the newer version (`newer_official`), null otherwise (docs/porting.md). Closed,
// it stays away until the page is loaded again: nothing is stored.
import { ref } from "vue";
import release from "../../release.json";

const newer = release.newer_official as string | null;
const closed = ref(false);
</script>

<template>
  <aside v-if="newer && !closed" class="newer">
    <p>
      <strong>NUX has released firmware {{ newer }}.</strong> At the moment the mod supports only
      {{ release.official }}. If you have the supported version of the official firmware, you can still use the patcher.
      Otherwise, please wait for the new release of the mod. Already patched pedals work with the drum editor as before.
    </p>
    <button type="button" aria-label="Close" @click="closed = true">×</button>
  </aside>
</template>

<style scoped>
/* A bar in the pedal's yellow across the whole window: the shadow fills the sides beyond main's
   width, clipped to the bar's height, so nothing widens the page. */
.newer {
  display: flex;
  align-items: start;
  gap: 1rem;
  padding: 0.7rem 0;
  background: var(--pedal);
  box-shadow: 0 0 0 100vmax var(--pedal);
  clip-path: inset(0 -100vmax);
  color: var(--ground);
  text-wrap: pretty;
}
strong {
  font-weight: 650;
}
p {
  flex: 1;
}
button {
  flex: none;
  width: 1.8rem;
  height: 1.8rem;
  margin: -0.15rem -0.3rem 0 0;
  border: 0;
  border-radius: 50%;
  background: none;
  font-size: 1.4rem;
  line-height: 1;
  cursor: pointer;
}
button:hover,
button:focus-visible {
  background: rgb(0 0 0 / 0.12);
}
</style>
