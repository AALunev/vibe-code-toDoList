<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { api, getToken, setToken, setOnUnauthorized } from './api.js'
import AuthView from './AuthView.vue'
import AdminView from './AdminView.vue'
import AccountView from './AccountView.vue'

const THEME_KEY = 'vue-todo:dark'
const POLL_MS = 5000 // список может обновляться на других устройствах — опрашиваем API

const user    = ref(null) // { id, username, is_admin } | null
const showAdmin = ref(false)   // показывать /admin вместо списка задач
const showAccount = ref(false) // показывать /account (личный кабинет) вместо списка задач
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

// ---------- Сессия ----------
let pollTimer = null

function startPoll() {
  stopPoll()
  pollTimer = setInterval(refresh, POLL_MS)
}
function stopPoll() {
  if (pollTimer) clearInterval(pollTimer)
  pollTimer = null
}

function onAuthorized({ token, user: u }) {
  setToken(token)
  user.value = u
  error.value = ''
  refresh()
  startPoll()
}

async function logout() {
  try { await api.logout() } catch { /* сервер недоступен — разлогиниваемся локально */ }
  setToken('')
  user.value = null
  todos.value = []
  showAdmin.value = false
  stopPoll()
}

// Истёкшая/невалидная сессия: 401 на запросе с токеном
setOnUnauthorized(() => {
  setToken('')
  user.value = null
  todos.value = []
  showAdmin.value = false
  stopPoll()
})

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

function goAccount() {
  showAdmin.value = false
  showAccount.value = true
  history.pushState({ account: true }, '', '/account')
}

function goAdmin() {
  showAdmin.value = true
  showAccount.value = false
  history.pushState({ admin: true }, '', '/admin')
}

function goTasks() {
  showAdmin.value = false
  showAccount.value = false
  history.pushState({}, '', '/')
}

// Кнопка «назад» в браузере / переход по URL на /admin и /account
function onPopState() {
  showAdmin.value = location.pathname === '/admin'
  showAccount.value = location.pathname === '/account'
}

onMounted(async () => {
  showAdmin.value = location.pathname === '/admin'
  showAccount.value = location.pathname === '/account'
  window.addEventListener('popstate', onPopState)
  if (getToken()) {
    try {
      user.value = await api.me() // восстановление сессии после reload
      if (!showAdmin.value) {
        refresh()
        startPoll()
      }
    } catch {
      setToken('') // токен невалиден/истёк
    }
  }
  loading.value = false
})
onUnmounted(() => {
  stopPoll()
  window.removeEventListener('popstate', onPopState)
})

watch(isDark, v => {
  document.documentElement.classList.toggle('dark', v)
  localStorage.setItem(THEME_KEY, JSON.stringify(v))
}, { immediate: true })
</script>

<template>
  <!-- Экран входа / регистрации -->
  <template v-if="!user">
    <button @click="toggleTheme" title="Сменить тему"
            class="fixed right-4 top-4 rounded-lg bg-white px-3 py-2 shadow-sm transition hover:shadow dark:bg-slate-900">
      {{ isDark ? '🌙' : '☀️' }}
    </button>
    <AuthView @auth="onAuthorized" />
  </template>

  <!-- Личный кабинет (/account) -->
  <AccountView v-else-if="showAccount" :user="user" :todos="todos" @back="goTasks" />

  <!-- Админ-панель (только для админа) -->
  <AdminView v-else-if="showAdmin && user.is_admin" @back="goTasks" />

  <!-- Не-админ на /admin: нет доступа -->
  <div v-else-if="showAdmin" class="mx-auto max-w-xl px-4 py-10 text-center">
    <p class="mb-4 text-slate-500">Нет доступа к админ-панели</p>
    <button @click="goTasks"
            class="rounded-lg bg-white px-4 py-2 text-sm shadow-sm transition hover:shadow dark:bg-slate-900">
      ← К задачам
    </button>
  </div>

  <!-- Список задач -->
  <div v-else class="mx-auto max-w-xl px-4 py-10">
    <!-- Заголовок -->
    <header class="mb-6 flex items-center justify-between gap-3">
      <h1 class="text-2xl font-semibold tracking-tight">Мои задачи</h1>
      <div class="flex items-center gap-2">
        <button @click="goAccount"
                class="rounded-lg bg-white px-3 py-2 text-sm shadow-sm transition hover:shadow dark:bg-slate-900">
          Личный кабинет
        </button>
        <button v-if="user.is_admin" @click="goAdmin"
                class="rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-indigo-500">
          Перейти в админ панель
        </button>
        <span class="text-sm text-slate-500">{{ user.username }}</span>
        <button @click="logout" title="Выйти"
                class="rounded-lg bg-white px-3 py-2 text-sm shadow-sm transition hover:text-red-600 dark:bg-slate-900">
          Выйти
        </button>
        <button @click="toggleTheme" title="Сменить тему"
                class="rounded-lg bg-white px-3 py-2 shadow-sm transition hover:shadow dark:bg-slate-900">
          {{ isDark ? '🌙' : '☀️' }}
        </button>
      </div>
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