<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { api } from './api.js'

const THEME_KEY = 'vue-todo:dark'
const POLL_MS = 5000 // общий список для всех — обновляем раз в несколько секунд

const todos   = ref([])
const loading = ref(true)
const error   = ref('')
const newTodo = ref('')
const filter  = ref('all')
const editing = ref(null)
const editText = ref('')
const isDark  = ref(loadTheme())

const filters = [
  { key: 'all', label: 'Все' },
  { key: 'active', label: 'Активные' },
  { key: 'done', label: 'Выполненные' },
]

const filtered = computed(() => todos.value.filter(t =>
  filter.value === 'active' ? !t.done : filter.value === 'done' ? t.done : true
))
const remaining = computed(() => todos.value.filter(t => !t.done).length)
const doneCount = computed(() => todos.value.length - remaining.value)

function loadTheme() {
  try { return JSON.parse(localStorage.getItem(THEME_KEY)) ?? false } catch { return false }
}

async function refresh() {
  try {
    todos.value = await api.list()
    error.value = ''
  } catch (e) {
    error.value = `Не загрузить задачи: ${e.message}`
  } finally {
    loading.value = false
  }
}

async function addTodo() {
  const text = newTodo.value.trim()
  if (!text) return
  try {
    todos.value.unshift(await api.create(text))
    newTodo.value = ''
    error.value = ''
  } catch (e) {
    error.value = `Не добавить задачу: ${e.message}`
  }
}

async function toggle(todo) {
  try {
    todo.done = (await api.update(todo.id, { done: !todo.done })).done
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
    todo.text = (await api.update(todo.id, { text })).text
    error.value = ''
  } catch (e) {
    error.value = `Не сохранить задачу: ${e.message}`
  }
}

async function remove(todo) {
  try {
    await api.remove(todo.id)
    todos.value = todos.value.filter(t => t.id !== todo.id)
    error.value = ''
  } catch (e) {
    error.value = `Не удалить задачу: ${e.message}`
  }
}

async function clearDone() {
  try {
    await api.clearDone()
    todos.value = todos.value.filter(t => !t.done)
    error.value = ''
  } catch (e) {
    error.value = `Не очистить выполненные: ${e.message}`
  }
}

const startEdit = (todo) => { editing.value = todo.id; editText.value = todo.text }
const toggleTheme = () => (isDark.value = !isDark.value)

let pollTimer = null
onMounted(() => {
  refresh()
  pollTimer = setInterval(refresh, POLL_MS)
})
onUnmounted(() => clearInterval(pollTimer))

watch(isDark, v => {
  document.documentElement.classList.toggle('dark', v)
  localStorage.setItem(THEME_KEY, JSON.stringify(v))
}, { immediate: true })
</script>

<template>
  <div class="mx-auto max-w-xl px-4 py-10">
    <!-- Заголовок -->
    <header class="mb-6 flex items-center justify-between">
      <h1 class="text-2xl font-semibold tracking-tight">Мои задачи</h1>
      <button @click="toggleTheme" title="Сменить тему"
              class="rounded-lg bg-white px-3 py-2 shadow-sm transition hover:shadow dark:bg-slate-900">
        {{ isDark ? '🌙' : '☀️' }}
      </button>
    </header>

    <!-- Ошибка API -->
    <p v-if="error" class="mb-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
      {{ error }}
    </p>

    <!-- Добавление -->
    <form @submit.prevent="addTodo" class="mb-4 flex gap-2">
      <input v-model="newTodo" autofocus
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

    <!-- Список -->
    <p v-if="loading" class="rounded-xl bg-white px-4 py-8 text-center text-slate-400 dark:bg-slate-900">
      Загрузка…
    </p>

    <ul v-else class="space-y-2">
      <li v-for="todo in filtered" :key="todo.id"
          class="group flex items-center gap-3 rounded-xl bg-white px-4 py-3 shadow-sm dark:bg-slate-900">
        <input type="checkbox" :checked="todo.done" @change="toggle(todo)"
               class="h-5 w-5 shrink-0 cursor-pointer rounded accent-indigo-600">

        <input v-if="editing === todo.id" v-model="editText"
               @keyup.enter="save(todo)" @keyup.esc="editing = null" @blur="save(todo)"
               class="flex-1 rounded bg-slate-50 px-2 py-1 outline-none ring-2 ring-indigo-500 dark:bg-slate-800">

        <span v-else @dblclick="startEdit(todo)"
              class="flex-1 break-words transition"
              :class="todo.done && 'text-slate-400 line-through dark:text-slate-500'">
          {{ todo.text }}
        </span>

        <button @click="remove(todo)" title="Удалить"
                class="shrink-0 rounded-lg px-2 py-1 text-slate-400 opacity-0 transition
                       hover:bg-red-50 hover:text-red-600 group-hover:opacity-100 dark:hover:bg-red-950">
          ✕
        </button>
      </li>
    </ul>

    <p v-if="!loading && !filtered.length" class="rounded-xl bg-white px-4 py-8 text-center text-slate-400 dark:bg-slate-900">
      {{ todos.length ? 'Здесь ничего нет 🎉' : 'Список пуст — добавьте первую задачу' }}
    </p>

    <!-- Низ -->
    <footer v-if="todos.length" class="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-slate-500">
      <span>{{ remaining }} из {{ todos.length }} осталось</span>

      <div class="flex gap-1 rounded-lg bg-white p-1 shadow-sm dark:bg-slate-900">
        <button v-for="f in filters" :key="f.key" @click="filter = f.key"
                class="rounded-md px-3 py-1 transition"
                :class="filter === f.key ? 'bg-indigo-600 text-white' : 'hover:bg-slate-100 dark:hover:bg-slate-800'">
          {{ f.label }}
        </button>
      </div>

      <button @click="clearDone" :disabled="!doneCount"
              class="rounded-lg px-2 py-1 transition hover:text-red-600 disabled:opacity-40">
        Очистить выполненные
      </button>
    </footer>
  </div>
</template>