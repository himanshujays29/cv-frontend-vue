<template>
  <aside class="fsm-tool-rail">
    <button class="fsm-tool-rail__synthesize" @click="$emit('synthesize')">
      <i class="fas fa-microchip"></i>
      <span>Synthesize</span>
    </button>

    <div class="fsm-tool-rail__group">
      <button
        v-for="item in toolItems"
        :key="item.id"
        :class="['fsm-tool-rail__button', { active: tool === item.id }]"
        :title="item.title"
        @click="$emit('set-tool', item.id)"
      >
        <i :class="item.icon"></i>
        <span>{{ item.label }}</span>
      </button>
    </div>

    <div class="fsm-tool-rail__group">
      <button
        class="fsm-tool-rail__button"
        :disabled="!canUndo"
        title="Undo (Ctrl+Z)"
        @click="$emit('undo')"
      >
        <i class="fas fa-undo"></i>
        <span>Undo</span>
      </button>
      <button
        class="fsm-tool-rail__button"
        :disabled="!canRedo"
        title="Redo (Ctrl+Y)"
        @click="$emit('redo')"
      >
        <i class="fas fa-redo"></i>
        <span>Redo</span>
      </button>
      <button
        class="fsm-tool-rail__button"
        :disabled="!hasSelection"
        title="Delete selected item"
        @click="$emit('delete-selected')"
      >
        <i class="fas fa-minus-circle"></i>
        <span>Delete</span>
      </button>
      <button
        class="fsm-tool-rail__button danger"
        title="Clear all states and transitions"
        @click="$emit('clear')"
      >
        <i class="fas fa-trash"></i>
        <span>Reset</span>
      </button>
    </div>

    <div class="fsm-tool-rail__footer">
      <div class="fsm-tool-rail__metric">
        <strong>{{ stats.states }}</strong>
        <span>States</span>
      </div>
      <div class="fsm-tool-rail__metric">
        <strong>{{ stats.transitions }}</strong>
        <span>Links</span>
      </div>
      <div class="fsm-tool-rail__metric">
        <strong>{{ stats.flipFlops }}</strong>
        <span>FFs</span>
      </div>
    </div>
  </aside>
</template>

<script setup lang="ts">
const props = defineProps<{
  tool: "select" | "state" | "transition";
  canUndo: boolean;
  canRedo: boolean;
  hasSelection: boolean;
  stats: {
    states: number;
    transitions: number;
    flipFlops: number;
  };
}>();

defineEmits<{
  (event: "set-tool", tool: "select" | "state" | "transition"): void;
  (event: "undo"): void;
  (event: "redo"): void;
  (event: "delete-selected"): void;
  (event: "clear"): void;
  (event: "synthesize"): void;
}>();

const toolItems = [
  {
    id: "select" as const,
    label: "Select",
    title: "Select and move states (S)",
    icon: "fas fa-mouse-pointer",
  },
  {
    id: "state" as const,
    label: "State",
    title: "Add a new state (A)",
    icon: "fas fa-circle",
  },
  {
    id: "transition" as const,
    label: "Link",
    title: "Connect two states (T)",
    icon: "fas fa-arrow-right",
  },
];
</script>

<style scoped>
.fsm-tool-rail {
  width: 112px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 18px 14px;
  border-right: 1px solid rgba(15, 23, 42, 0.08);
  background: rgba(255, 255, 255, 0.74);
  backdrop-filter: blur(18px);
}

.fsm-tool-rail__synthesize {
  border: none;
  border-radius: 18px;
  background: linear-gradient(135deg, #0f766e, #115e59);
  color: #f8fafc;
  padding: 14px 12px;
  font-size: 0.88rem;
  font-weight: 700;
  display: grid;
  gap: 6px;
  justify-items: center;
  cursor: pointer;
  box-shadow: 0 16px 28px rgba(15, 118, 110, 0.18);
}

.fsm-tool-rail__synthesize:hover {
  transform: translateY(-1px);
}

.fsm-tool-rail__group {
  display: grid;
  gap: 8px;
}

.fsm-tool-rail__button {
  border: 1px solid rgba(15, 23, 42, 0.08);
  border-radius: 16px;
  background: rgba(248, 250, 252, 0.92);
  color: #334155;
  padding: 10px 8px;
  display: grid;
  gap: 6px;
  justify-items: center;
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
  transition:
    transform 0.2s ease,
    border-color 0.2s ease,
    background 0.2s ease,
    color 0.2s ease;
}

.fsm-tool-rail__button:hover:not(:disabled) {
  border-color: rgba(15, 118, 110, 0.35);
  background: rgba(240, 253, 250, 0.96);
  color: #0f766e;
  transform: translateY(-1px);
}

.fsm-tool-rail__button.active {
  border-color: rgba(15, 118, 110, 0.45);
  background: linear-gradient(135deg, rgba(15, 118, 110, 0.14), rgba(14, 165, 233, 0.08));
  color: #0f766e;
}

.fsm-tool-rail__button.danger:hover:not(:disabled) {
  border-color: rgba(190, 24, 93, 0.28);
  background: rgba(255, 241, 242, 0.96);
  color: #be185d;
}

.fsm-tool-rail__button:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.fsm-tool-rail__footer {
  margin-top: auto;
  display: grid;
  gap: 8px;
}

.fsm-tool-rail__metric {
  border-radius: 16px;
  background: rgba(248, 250, 252, 0.88);
  border: 1px solid rgba(15, 23, 42, 0.08);
  padding: 10px 8px;
  text-align: center;
}

.fsm-tool-rail__metric strong {
  display: block;
  font-size: 1rem;
  color: #0f172a;
}

.fsm-tool-rail__metric span {
  font-size: 0.72rem;
  color: #64748b;
  text-transform: uppercase;
  letter-spacing: 0.08em;
}
</style>
