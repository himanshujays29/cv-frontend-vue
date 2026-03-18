<template>
  <div v-if="transition" class="fsm-dialog-backdrop" @click.self="$emit('close')">
    <div class="fsm-dialog">
      <div class="fsm-dialog__header">
        <div>
          <p class="fsm-dialog__eyebrow">Transition</p>
          <h3>Transition Properties</h3>
        </div>
        <button class="fsm-dialog__icon-btn" @click="$emit('close')">
          <i class="fas fa-times"></i>
        </button>
      </div>

      <div class="fsm-dialog__body">
        <div class="fsm-field-grid">
          <label class="fsm-field">
            <span>From</span>
            <select v-model="localTransition.from">
              <option v-for="state in states" :key="`from-${state.id}`" :value="state.id">
                {{ state.label }}
              </option>
            </select>
          </label>

          <label class="fsm-field">
            <span>To</span>
            <select v-model="localTransition.to">
              <option v-for="state in states" :key="`to-${state.id}`" :value="state.id">
                {{ state.label }}
              </option>
            </select>
          </label>
        </div>

        <label class="fsm-field">
          <span>Label</span>
          <input
            v-model="localTransition.label"
            type="text"
            placeholder="Leave blank to auto-generate"
          />
        </label>

        <div class="fsm-field">
          <span>Inputs</span>
          <div class="fsm-toggle-list">
            <div v-for="input in inputs" :key="input" class="fsm-toggle-list__row">
              <strong>{{ input }}</strong>
              <div class="fsm-binary-toggle">
                <button
                  v-for="value in [0, 1]"
                  :key="`${input}-${value}`"
                  :class="{ active: Number(localTransition.inputs[input] ?? 0) === value }"
                  @click="setInput(input, value)"
                >
                  {{ value }}
                </button>
              </div>
            </div>
          </div>
        </div>

        <div v-if="fsmType === 'MEALY' && outputs.length > 0" class="fsm-field">
          <span>Outputs</span>
          <div class="fsm-toggle-list">
            <div v-for="output in outputs" :key="output" class="fsm-toggle-list__row">
              <strong>{{ output }}</strong>
              <div class="fsm-binary-toggle">
                <button
                  v-for="value in [0, 1]"
                  :key="`${output}-${value}`"
                  :class="{ active: Number(localTransition.outputs?.[output] ?? 0) === value }"
                  @click="setOutput(output, value)"
                >
                  {{ value }}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="fsm-dialog__footer">
        <button class="fsm-btn danger" @click="$emit('delete')">
          <i class="fas fa-trash"></i>
          Delete
        </button>
        <div class="fsm-dialog__footer-spacer"></div>
        <button class="fsm-btn ghost" @click="$emit('close')">Cancel</button>
        <button class="fsm-btn primary" @click="saveTransition">Save</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, watch } from "vue";
import type { FSMState, FSMTransition, FSMType } from "../../../types/fsm";

const props = defineProps<{
  transition: FSMTransition | null;
  fsmType: FSMType;
  inputs: string[];
  outputs: string[];
  states: FSMState[];
}>();

const emit = defineEmits<{
  (event: "save", updates: Partial<FSMTransition>): void;
  (event: "delete"): void;
  (event: "close"): void;
}>();

const localTransition = ref({
  from: "",
  to: "",
  label: "",
  inputs: {} as Record<string, number | string>,
  outputs: {} as Record<string, number>,
});

watch(
  () => props.transition,
  (transition) => {
    if (!transition) return;
    localTransition.value = {
      from: transition.from,
      to: transition.to,
      label: transition.label || "",
      inputs: { ...(transition.inputs || {}) },
      outputs: { ...(transition.outputs || {}) },
    };
  },
  { immediate: true },
);

function setInput(name: string, value: number) {
  localTransition.value.inputs[name] = value;
}

function setOutput(name: string, value: number) {
  localTransition.value.outputs[name] = value;
}

function saveTransition() {
  emit("save", {
    from: localTransition.value.from,
    to: localTransition.value.to,
    label: localTransition.value.label.trim(),
    inputs: { ...localTransition.value.inputs },
    outputs: { ...localTransition.value.outputs },
  });
}
</script>

<style scoped>
.fsm-dialog-backdrop {
  position: fixed;
  inset: 0;
  z-index: 2000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(15, 23, 42, 0.48);
  backdrop-filter: blur(6px);
}

.fsm-dialog {
  width: min(620px, 100%);
  border-radius: 28px;
  background: linear-gradient(180deg, #ffffff, #f8fafc);
  box-shadow: 0 30px 60px rgba(15, 23, 42, 0.22);
  overflow: hidden;
}

.fsm-dialog__header,
.fsm-dialog__footer {
  display: flex;
  align-items: center;
  padding: 20px 24px;
}

.fsm-dialog__header {
  justify-content: space-between;
  border-bottom: 1px solid rgba(148, 163, 184, 0.22);
}

.fsm-dialog__header h3 {
  margin: 2px 0 0;
  font-size: 1.2rem;
  color: #0f172a;
}

.fsm-dialog__eyebrow {
  margin: 0;
  font-size: 0.76rem;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: #0f766e;
}

.fsm-dialog__icon-btn {
  border: none;
  background: rgba(241, 245, 249, 0.95);
  width: 40px;
  height: 40px;
  border-radius: 999px;
  color: #475569;
  cursor: pointer;
}

.fsm-dialog__body {
  display: grid;
  gap: 18px;
  padding: 24px;
}

.fsm-field {
  display: grid;
  gap: 8px;
}

.fsm-field span {
  font-size: 0.88rem;
  font-weight: 700;
  color: #334155;
}

.fsm-field input,
.fsm-field select {
  width: 100%;
  border: 1px solid rgba(148, 163, 184, 0.35);
  border-radius: 16px;
  padding: 12px 14px;
  background: rgba(255, 255, 255, 0.92);
}

.fsm-field-grid {
  display: grid;
  gap: 14px;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.fsm-toggle-list {
  display: grid;
  gap: 10px;
}

.fsm-toggle-list__row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-radius: 18px;
  padding: 12px 14px;
  background: rgba(248, 250, 252, 0.92);
  border: 1px solid rgba(148, 163, 184, 0.2);
}

.fsm-binary-toggle {
  display: inline-grid;
  grid-auto-flow: column;
  gap: 8px;
}

.fsm-binary-toggle button {
  width: 40px;
  height: 36px;
  border-radius: 12px;
  border: 1px solid rgba(148, 163, 184, 0.26);
  background: white;
  color: #475569;
  cursor: pointer;
}

.fsm-binary-toggle button.active {
  border-color: rgba(15, 118, 110, 0.4);
  background: rgba(15, 118, 110, 0.12);
  color: #0f766e;
  font-weight: 700;
}

.fsm-dialog__footer {
  border-top: 1px solid rgba(148, 163, 184, 0.22);
  gap: 10px;
}

.fsm-dialog__footer-spacer {
  flex: 1;
}

.fsm-btn {
  border: none;
  border-radius: 16px;
  padding: 11px 16px;
  font-weight: 700;
  cursor: pointer;
}

.fsm-btn.primary {
  background: linear-gradient(135deg, #0f766e, #115e59);
  color: #f8fafc;
}

.fsm-btn.ghost {
  background: rgba(241, 245, 249, 0.95);
  color: #334155;
}

.fsm-btn.danger {
  background: rgba(255, 241, 242, 0.98);
  color: #be185d;
}
</style>
