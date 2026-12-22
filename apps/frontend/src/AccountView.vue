<script setup>
import { ref, computed } from 'vue'
import { api } from './api.js'

// Личный кабинет: username, счётчики задач и смена пароля (FR2/FR3)
const props = defineProps({
  user:  { type: Object, required: true }, // { id, username }
  todos: { type: Array, default: () => [] },
})
const emit = defineEmits(['back']) // ← К задачам

const remaining = computed(() => props.todos.filter(t => !t.done).length)

// ---------- Форма смены пароля ----------
const showForm  = ref(false)
const current   = ref('')
const next      = ref('')
const repeat    = ref('')
const saving    = ref(false)
const error     = ref('')
const success   = ref('')

function openForm() {
  showForm.value = true
  current.value = ''
  next.value = ''
  repeat.value = ''
  error.value = ''
  success.value = ''
}

function closeForm() {
  showForm.value = false
  error.value = ''
}

async function submit() {
  error.value = ''
  success.value = ''
  if (!current.value) { error.value = 'Введите текущий пароль'; return }
  if (next.value.length < 6) { error.value = 'Новый пароль: минимум 6 символов'; return }
  if (next.value !== repeat.value) { error.value = 'Новый пароль и повтор не совпадают'; return }

  saving.value = true
  try {
    await api.changePassword(current.value, next.value)
    success.value = 'Пароль изменён. Другие сессии завершены.'
    current.value = ''
    next.value = ''
    repeat.value = ''
    showForm.value = false
  } catch (e) {
    error.value = e.message || 'Не изменить пароль'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="mx-auto max-w-xl px-4 py-10">
    <!-- Заголовок -->
    <header class="mb-6 flex items-center justify-between gap-3">
      <h1 class="text-2xl font-semibold tracking-tight">Личный кабинет</h1>
      <button @click="emit('back')"
              class="rounded-lg bg-white px-3 py-2 text-sm shadow-sm transition hover:shadow dark:bg-slate-900">
        ← К задачам
      </button>
    </header>

    <!-- Профиль -->
    <section class="mb-4 rounded-xl bg-white px-4 py-4 shadow-sm dark:bg-slate-900">
      <p class="text-sm text-slate-500">Пользователь</p>
      <p class="text-lg font-medium">{{ user.username }}</p>
      <div class="mt-3 flex gap-6 text-sm text-slate-500">
        <span>Всего задач: <strong class="text-slate-700 dark:text-slate-300">{{ todos.length }}</strong></span>
        <span>Осталось: <strong class="text-slate-700 dark:text-slate-300">{{ remaining }}</strong></span>
      </div>
    </section>

    <!-- Ошибка / успех -->
    <p v-if="error" class="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
      {{ error }}
    </p>
    <p v-if="success" class="mb-4 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
      {{ success }}
    </p>

    <!-- Смена пароля -->
    <section class="rounded-xl bg-white px-4 py-4 shadow-sm dark:bg-slate-900">
      <button v-if="!showForm" @click="openForm"
              class="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-500">
        Сменить пароль
      </button>

      <form v-else @submit.prevent="submit" class="space-y-3">
        <input v-model="current" type="password" autocomplete="current-password" placeholder="Текущий пароль"
               class="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 outline-none
                      placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200
                      dark:border-slate-800 dark:bg-slate-900 dark:focus:ring-indigo-900/40">
        <input v-model="next" type="password" autocomplete="new-password" placeholder="Новый пароль (минимум 6 символов)"
               class="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 outline-none
                      placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200
                      dark:border-slate-800 dark:bg-slate-900 dark:focus:ring-indigo-900/40">
        <input v-model="repeat" type="password" autocomplete="new-password" placeholder="Повторите новый пароль"
               class="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 outline-none
                      placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200
                      dark:border-slate-800 dark:focus:ring-indigo-900/40">

        <div class="flex gap-2 pt-1">
          <button type="submit" :disabled="saving"
                  class="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition
                         hover:bg-indigo-500 disabled:opacity-40">
            {{ saving ? 'Сохранение…' : 'Сохранить' }}
          </button>
          <button type="button" @click="closeForm"
                  class="rounded-xl bg-slate-100 px-4 py-2 text-sm transition hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700">
            Отмена
          </button>
        </div>
      </form>
    </section>
  </div>
</template>