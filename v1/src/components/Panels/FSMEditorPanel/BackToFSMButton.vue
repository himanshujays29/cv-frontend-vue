<template>
  <button v-if="showButton" class="fsm-return-button" @click="goBack">
    <i class="fas fa-arrow-left"></i>
    <span>Back to FSM</span>
  </button>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import { getStoredFSMScopeId, switchBackToFSM } from "../../../simulator/src/fsmMode";
import { useSimulatorMobileStore } from "../../../store/simulatorMobileStore";

const simulatorMobileStore = useSimulatorMobileStore();
const hasStoredScope = ref(false);

let intervalId: ReturnType<typeof setInterval> | null = null;

function refreshStoredScope() {
  hasStoredScope.value = getStoredFSMScopeId() !== null;
}

onMounted(() => {
  refreshStoredScope();
  intervalId = setInterval(refreshStoredScope, 500);
});

onUnmounted(() => {
  if (intervalId) {
    clearInterval(intervalId);
  }
});

const showButton = computed(() => !simulatorMobileStore.isFSM && hasStoredScope.value);

function goBack() {
  switchBackToFSM();
  simulatorMobileStore.isFSM = true;
  hasStoredScope.value = false;
}
</script>

<style scoped>
.fsm-return-button {
  position: fixed;
  top: 56px;
  left: 22px;
  z-index: 1200;
  display: inline-flex;
  align-items: center;
  gap: 10px;
  border: none;
  border-radius: 999px;
  padding: 12px 18px;
  background: linear-gradient(135deg, #111827, #1f2937);
  color: #f8fafc;
  font-weight: 700;
  cursor: pointer;
  box-shadow: 0 16px 32px rgba(15, 23, 42, 0.24);
}

.fsm-return-button:hover {
  transform: translateY(-1px);
}
</style>
