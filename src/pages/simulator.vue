<template>
    <Navbar />
    <ContextMenu />
    <Extra />
    <Helper />
    <FSMEditor
        v-model="fsmEditorOpen"
        :project-context="fsmProjectContext"
        :generate-circuit-project-data="generateCircuitProjectData"
    />
</template>

<script setup lang="ts">
import Navbar from '@/Navbar/Navbar.vue'
import ContextMenu from '@/ContextMenu/ContextMenu.vue'
import Extra from '@/Extra.vue'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { setup as setupSimulator } from '../simulator/src/setup'
import Helper from '#/components/helpers/Helper.vue'
import { FSMEditor, FSM_EDITOR_OPEN_EVENT } from '#/fsm'
import { generateSaveData } from '#/simulator/src/data/save'
import { useProjectStore } from '#/store/projectStore'

type BrowserWindowWithProjectIds = Window &
    typeof globalThis & {
        logixProjectId?: string | number | null
        projectId?: string | number | null
    }

const projectStore = useProjectStore()
const fsmEditorOpen = ref(false)

const fsmProjectContext = computed(() => {
    if (typeof window === 'undefined') {
        return {
            projectId: null,
            projectName: projectStore.getProjectName,
        }
    }

    const browserWindow = window as BrowserWindowWithProjectIds

    return {
        projectId: browserWindow.logixProjectId ?? browserWindow.projectId ?? null,
        projectName: projectStore.getProjectName,
    }
})

async function generateCircuitProjectData() {
    const projectData = await generateSaveData(projectStore.getProjectName, false)

    if (projectData instanceof Error) {
        throw projectData
    }

    return projectData
}

function openFsmEditor() {
    fsmEditorOpen.value = true
}

onMounted(() => {
    document.addEventListener(FSM_EDITOR_OPEN_EVENT, openFsmEditor)
    setupSimulator()
})

onBeforeUnmount(() => {
    document.removeEventListener(FSM_EDITOR_OPEN_EVENT, openFsmEditor)
})
</script>
