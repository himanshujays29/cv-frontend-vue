<template>
  <v-menu open-on-hover location="bottom" v-model="menuButtonIsActive">
      <template v-slot:activator="{ props }">
          <v-btn
              id="navbarMenuButton"
              :class="menuButtonIsActive ? 'activeMenuButton' : ''"
              class="navbarMenuButton"
              color="transparent"
              size="small"
              flat
              @click.prevent="menuButtonIsActive = true"
              v-bind="props"
              :append-icon="
                  menuButtonIsActive ? 'mdi-menu-up' : 'mdi-menu-down'
              "
          >
              {{ $t('simulator.nav.' + navbarItem.text + '.heading') }}
          </v-btn>
      </template>
      <div class="menuListContainer">
          <v-list class="menuList">
              <v-list-item
                  class="menuListItem"
                  v-for="(listItem, index) in navbarItem.dropdownItems"
                  :key="index"
                  density="compact"
                  :id="listItem.itemid"
                  :aria-label="$t(getMenuItemPath(listItem))"
                  @click.stop="handleMenuItemClick(listItem)"
                  v-bind="
                  Object.fromEntries(
                      listItem.attributes.map((attr:AttrType) => [
                          attr.name,
                          attr.value,
                      ])
                  )
              "
              >
                  <v-list-item-title class="menuListItemTitle">
                      <span
                          v-if="listItem.icon === 'fsm-synthesizer'"
                          class="menuListItemIcon"
                          aria-hidden="true"
                      >
                          <svg viewBox="0 0 32 32">
                              <path
                                  d="M7 7a3 3 0 1 1 0 6 3 3 0 0 1 0-6Zm18 0a3 3 0 1 1 0 6 3 3 0 0 1 0-6ZM7 19a3 3 0 1 1 0 6 3 3 0 0 1 0-6Zm4-9h10M9.6 12.2l5.3 7.5M23 13v6"
                                  fill="none"
                                  stroke="currentColor"
                                  stroke-linecap="round"
                                  stroke-linejoin="round"
                                  stroke-width="2.2"
                              />
                          </svg>
                      </span>
                      <span>{{
                          $t(
                              'simulator.nav.' +
                                  navbarItem.text +
                                  '.' +
                                  listItem.item
                          )
                      }}</span>
                  </v-list-item-title>
              </v-list-item>
          </v-list>
      </div>
  </v-menu>
</template>

<script lang="ts" setup>
import logixFunction from '#/simulator/src/data'
import { ref, onMounted, onUnmounted } from 'vue'
interface AttrType {
  name: string
  value: string
}
const props = defineProps({
  navbarItem: { type: Object, default: () => {} },
})
const menuButtonIsActive = ref(false)

function getMenuItemPath(listItem: { item: string }) {
  return `simulator.nav.${props.navbarItem.text}.${listItem.item}`
}

function handleMenuItemClick(listItem: { itemid?: string | null }) {
  const actionId = typeof listItem.itemid === 'string' ? listItem.itemid.trim() : ''

  if (!actionId) {
      menuButtonIsActive.value = false
      return
  }

  const action = (logixFunction as Record<string, (() => void) | undefined>)[actionId]

  if (typeof action === 'function') {
      action()
  }

  menuButtonIsActive.value = false
}

const closeMenu = () => {
  menuButtonIsActive.value = false
}
onMounted(() => {
  document.addEventListener('ui:close-menus', closeMenu)
})
onUnmounted(() => {
  document.removeEventListener('ui:close-menus', closeMenu)
})
</script>

<style scoped>
.navbarMenuButton {
  color: white !important;
  font-size: 1rem !important;
  font-weight: 400 !important;
  text-transform: capitalize !important;
  padding: 0 0 0 0.3rem !important;
  letter-spacing: 0 !important;
}
.menuList {
  /* height: auto; */
  backdrop-filter: blur(5px) !important;
  border-radius: 5px !important;
  border: 0.5px solid var(--br-primary) !important;
  background: var(--bg-primary-moz) !important;
  background-color: var(--bg-primary-chr) !important;
  color: white !important;
}
/* .v-btn {
  color: white !important;
} */
.activeMenuButton {
  /* outline: 1px solid white; */
  border-bottom: solid;
}
.menuListContainer {
  margin-top: 5px;
  /* transform: translate(-100%, 0%); */
  overflow-y: auto;
}
/* .menuList {
  width: 100%;
} */
.menuListItem:hover,
.menuListItem:active {
  background-color: var(--cus-btn-hov--bg) !important;
  color: var(--cus-btn-hov-text) !important;
}
.menuListContainer::before {
  background-color: transparent;
  border-top: 1px solid var(--br-primary);
  border-right: 1px solid var(--br-primary);
  content: '';
  width: 10px;
  display: inline-block;
  height: 10px;
  position: absolute;
  transform: translate(2.5rem, -3px) rotate(-45deg);
}

.menuListItemTitle {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
}

.menuListItemIcon {
  width: 1rem;
  height: 1rem;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--text-lite, #ffffff);
  flex-shrink: 0;
}

.menuListItemIcon svg {
  width: 1rem;
  height: 1rem;
}
</style>

<style>
.navbarMenuButton i {
  margin: 0 !important;
}
</style>
