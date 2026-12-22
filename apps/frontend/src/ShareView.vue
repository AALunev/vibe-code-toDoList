<script setup>
// Публичная страница /s/<token>: список по ссылке шаринга, без авторизации.
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { api } from './api.js'

const props = defineProps({ token: { type: String, required: true } })

const THEME_KEY = 'vue-todo:dark'
const POLL_MS = 5000

const data     = ref(null) // { list_name, owner_username, mode, todos } | null
const loading  = ref(true)
const invalid  = ref(false) // токен не найден / отозван / недоступен
const error    = ref('')
const newTodo  = ref('')
const editing  = ref(null)
const editText = ref('')
const isDark   = ref(loadTheme())

let pollTimer = null

const isEdit = computed(() => data.value?.mode === 'edit')
const todos = computed(() => data.value?.todos ?? [])
const remaining = computed(() => todos.value.filter(t => !t.done).length)

function loadTheme() {
  try { return JSON.parse(localStorage.getItem(THEME_KEY)) ?? false } catch { return false }
}

watch(isDark, v => {
  document.documentElement.classList.toggle('dark', v)
  localStorage.setItem(THEME_KEY, JSON.stringify(v))
}, { immediate: true })

// ---------- Загрузка и опрос ----------
async function load() {
  try {
    data.value = await api.shareInfo(props.token)
    invalid.value = false
  } catch (e) {
    // 404 (токен не найден/отозван) или сервер недоступен — показываем «ссылка недействительна»
    invalid.value = true
    data.value = null
  } finally {
    loading.value = false
  }
}

function startPoll() {
  stopPoll()
  pollTimer = setInterval(load, POLL_MS)
}
function stopPoll() {
  if (pollTimer) clearInterval(pollTimer)
  pollTimer = null
}

onMounted(() => {
  load()
  startPoll()
})
onUnmounted(() => stopPoll())

// ---------- Задачи (только в режиме edit) ----------
async function addTodo() {
  const text = newTodo.value.trim()
  if (!text) return
  try {
    data.value.todos.unshift(await api.shareAddTodo(props.token, text))
    newTodo.value = ''
    error.value = ''
  } catch (e) {
    error.value = `Не добавить задачу: ${e.message}`
  }
}

async function toggle(todo) {
  try {
    const updated = await api.shareUpdateTodo(props.token, todo.id, { done: !todo.done })
    todo.done = updated.done
    error.value = ''
  } catch (e) {
    error.value = `Не обновить задачу: ${e.message}`
  }
}

async function save(todo) {
  const text = editText.value.trim()
  editing.value = null
  if (!text || text === todo.text) return
  try {
    const updated = await api.shareUpdateTodo(props.token, todo.id, { text })
    todo.text = updated.text
    error.value = ''
  } catch (e) {
    error.value = `Не сохранить задачу: ${e.message}`
  }
}

async function remove(todo) {
  try {
    await api.shareRemoveTodo(props.token, todo.id)
    data.value.todos = data.value.todos.filter(t => t.id !== todo.id)
    error.value = ''
  } catch (e) {
    error.value = `Не удалить задачу: ${e.message}`
  }
}

const startEdit = (todo) => { editing.value = todo.id; editText.value = todo.text }
const toggleTheme = () => (isDark.value = !isDark.value)
</script>

<template>
  <div class="mx-auto max-w-xl px-4 py-10">
    <!-- Ссылка недействительна / отозвана -->
    <div v-if="invalid" class="py-16 text-center">
      <p class="mb-4 text-lg font-medium text-slate-600 dark:text-slate-300">Ссылка недействительна</p>
      <p class="text-sm text-slate-400">Доступ к списку не найден или был остановлен владельцем.</p>
    </div>

    <template v-else-if="data">
      <!-- Заголовок: имя списка + владелец -->
      <header class="mb-6 flex items-center justify-between gap-3">
        <h1 class="text-2xl font-semibold tracking-tight">
          {{ data.list_name }}
          <span class="text-base font-normal text-slate-500">— владелец {{ data.owner_username }}</span>
        </h1>
        <button @click="toggleTheme" title="Сменить тему"
                class="rounded-lg bg-white px-3 py-2 shadow-sm transition hover:shadow dark:bg-slate-900">
          {{ isDark ? '🌙' : '☀️' }}
        </button>
      </header>

      <p class="mb-4 text-sm text-slate-400">
        {{ isEdit ? 'Общий список — можно редактировать' : 'Общий список — только просмотр' }}
      </p>

      <p v-if="error" class="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
        {{ error }}
      </p>

      <!-- Добавление — только в режиме edit -->
      <form v-if="isEdit" @submit.prevent="addTodo" class="mb-4 flex gap-2">
        <input v-model="newTodo"
               class="flex-1 rounded-xl border border-slate-200 bg-white px-4 py-3 outline-none
                      placeholder:text-slate-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200
                      dark:border-slate-800 dark:bg-slate-900 dark:focus:ring-indigo-900/40"
               placeholder="Что нужно сделать?">
        <button type="submit" :disabled="!newTodo.trim()"
                class="rounded-xl bg-indigo-600 px-4 py-3 font-medium text-white transition
                       hover:bg-indigo-500 disabled:opacity-40 disabled:hover:bg-indigo-600">
          Добавить
        </button>
      </form>

      <p v-if="loading" class="rounded-xl bg-white px-4 py-8 text-center text-slate-400 dark:bg-slate-900">
        Загрузка…
      </p>

      <ul v-else class="space-y-2">
        <li v-for="todo in todos" :key="todo.id"
            class="group flex items-center gap-3 rounded-xl bg-white px-4 py-3 shadow-sm dark:bg-slate-900">
          <input v-if="isEdit" type="checkbox" :checked="todo.done" @change="toggle(todo)"
                 class="h-5 w-5 shrink-0 cursor-pointer rounded accent-indigo-600">
          <span v-else class="h-5 w-5 shrink-0 text-center" :class="todo.done && 'text-indigo-600'">
            {{ todo.done ? '✓' : '' }}
          </span>

          <input v-if="isEdit && editing === todo.id" v-model="editText"
                 @keyup.enter="save(todo)" @keyup.esc="editing = null" @blur="save(todo)"
                 class="flex-1 rounded bg-slate-50 px-2 py-1 outline-none ring-2 ring-indigo-500 dark:bg-slate-800">

          <span v-else @dblclick="isEdit && startEdit(todo)"
                class="flex-1 break-words transition"
                :class="todo.done && 'text-slate-400 line-through dark:text-slate-500'">
            {{ todo.text }}
          </span>

          <button v-if="isEdit" @click="remove(todo)" title="Удалить"
                  class="shrink-0 rounded-lg px-2 py-1 text-slate-400 opacity-0 transition
                         hover:bg-red-50 hover:text-red-600 group-hover:opacity-100 dark:hover:bg-red-950">
            ✕
          </button>
        </li>
      </ul>

      <p v-if="!loading && !todos.length" class="rounded-xl bg-white px-4 py-8 text-center text-slate-400 dark:bg-slate-900">
        {{ isEdit ? 'Список пуст — добавьте первую задачу' : 'В списке нет задач' }}
      </p>

      <!-- Счётчик (дефолт: показать, без фильтров и «Очистить выполненные» — ТЗ §4, п.4 решений) -->
      <footer v-if="todos.length" class="mt-4 text-sm text-slate-500">
        {{ remaining }} из {{ todos.length }} осталось
      </footer>
    </template>

    <p v-else-if="loading" class="rounded-xl bg-white px-4 py-8 text-center text-slate-400 dark:bg-slate-900">
      Загрузка…
    </p>
  </div>
</template>