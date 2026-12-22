<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { api, getToken, setToken, setOnUnauthorized } from './api.js'
import AuthView from './AuthView.vue'
import AdminView from './AdminView.vue'
import AccountView from './AccountView.vue'
import ShareView from './ShareView.vue'

const THEME_KEY = 'vue-todo:dark'
const ACTIVE_LIST_KEY = 'vue-todo:activeList'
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

// Списки
const lists       = ref([])
const activeListId = ref(null)
const currentList  = computed(() => lists.value.find(l => l.id === activeListId.value) ?? null)

// Публичная страница /s/<token> — рендерится без сессии
const shareToken = ref('')

// Модалка шаринга
const shareModal = ref(null)      // список, для которого открыта модалка
const shareInfo = ref(null)       // { share_token, share_mode } | null (null = не расшарен)
const shareMode = ref('view')     // выбранный режим (радио при создании / переключение после)
const shareModalError = ref('')
const linkCopied = ref(false)
const shareUrl = computed(() => (shareInfo.value ? `${location.origin}/s/${shareInfo.value.share_token}` : ''))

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

async function onAuthorized({ token, user: u }) {
  setToken(token)
  user.value = u
  error.value = ''
  await loadLists()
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
    todos.value = await api.list(activeListId.value ?? undefined)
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
    todos.value.unshift(await api.create(text, activeListId.value ?? undefined))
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

// ---------- Списки ----------
async function loadLists() {
  try {
    lists.value = await api.lists()
    // Активный список из localStorage валидируется; если удалён/нет — первый
    let stored = null
    try { stored = Number(localStorage.getItem(ACTIVE_LIST_KEY)) } catch { /* нет localStorage */ }
    const valid = lists.value.some(l => l.id === stored)
    activeListId.value = valid ? stored : (lists.value[0]?.id ?? null)
  } catch (e) {
    error.value = `Не загрузить списки: ${e.message}`
  }
}

function setActiveList(id) {
  activeListId.value = id
  try { localStorage.setItem(ACTIVE_LIST_KEY, String(id)) } catch { /* нет localStorage */ }
  refresh()
}

async function createList() {
  const name = window.prompt('Название списка')
  if (name === null) return
  try {
    const list = await api.createList(name.trim())
    lists.value.push(list)
    setActiveList(list.id) // допущение ТЗ §10: новый список становится активным сразу
  } catch (e) {
    error.value = `Не создать список: ${e.message}`
  }
}

async function renameList() {
  const name = window.prompt('Новое название списка', currentList.value?.name ?? '')
  if (name === null || !name.trim()) return
  try {
    const updated = await api.renameList(activeListId.value, name.trim())
    lists.value = lists.value.map(l => (l.id === updated.id ? updated : l))
    error.value = ''
  } catch (e) {
    error.value = `Не переименовать список: ${e.message}`
  }
}

async function removeList() {
  if (!window.confirm('Удалить список вместе со всеми задачами внутри?')) return
  try {
    await api.removeList(activeListId.value)
    lists.value = lists.value.filter(l => l.id !== activeListId.value)
    activeListId.value = lists.value[0]?.id ?? null
    try { localStorage.setItem(ACTIVE_LIST_KEY, String(activeListId.value)) } catch { /* нет localStorage */ }
    refresh()
    error.value = ''
  } catch (e) {
    error.value = `Не удалить список: ${e.message}`
  }
}

// ---------- Шаринг (модалка) ----------
function openShare(list) {
  shareModal.value = list
  shareInfo.value = list.share_token ? { share_token: list.share_token, share_mode: list.share_mode } : null
  shareMode.value = list.share_mode || 'view'
  shareModalError.value = ''
  linkCopied.value = false
}

function closeShare() {
  shareModal.value = null
}

function patchListShares(id, info) {
  lists.value = lists.value.map(l =>
    l.id === id ? { ...l, share_token: info?.share_token ?? null, share_mode: info?.share_mode ?? null } : l
  )
}

async function startShare() {
  try {
    const info = await api.createShare(shareModal.value.id, shareMode.value)
    shareInfo.value = info
    patchListShares(shareModal.value.id, info)
    shareModalError.value = ''
  } catch (e) {
    shareModalError.value = `Не создать ссылку: ${e.message}`
  }
}

async function changeShareMode(mode) {
  shareMode.value = mode
  try {
    const info = await api.setShareMode(shareModal.value.id, mode)
    shareInfo.value = info
    patchListShares(shareModal.value.id, info)
    shareModalError.value = ''
  } catch (e) {
    shareModalError.value = `Не сменить режим: ${e.message}`
  }
}

async function stopShare() {
  try {
    await api.revokeShare(shareModal.value.id)
    shareInfo.value = null
    patchListShares(shareModal.value.id, null)
    shareModalError.value = ''
  } catch (e) {
    shareModalError.value = `Не остановить доступ: ${e.message}`
  }
}

async function refreshLink() {
  try {
    const info = await api.refreshShare(shareModal.value.id)
    shareInfo.value = info
    patchListShares(shareModal.value.id, info)
    linkCopied.value = false
    shareModalError.value = ''
  } catch (e) {
    shareModalError.value = `Не обновить ссылку: ${e.message}`
  }
}

async function copyLink() {
  try {
    await navigator.clipboard.writeText(shareUrl.value)
    linkCopied.value = true
    setTimeout(() => (linkCopied.value = false), 2000)
  } catch { /* clipboard недоступен — скопируйте ссылку вручную */ }
}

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

function pathnameShareToken() {
  const p = location.pathname
  return p.startsWith('/s/') ? decodeURIComponent(p.slice(3)) : ''
}

// Кнопка «назад» в браузере / переход по URL на /admin, /account и /s/<token>
function onPopState() {
  shareToken.value = pathnameShareToken()
  if (shareToken.value) return
  showAdmin.value = location.pathname === '/admin'
  showAccount.value = location.pathname === '/account'
}

onMounted(async () => {
  shareToken.value = pathnameShareToken()
  window.addEventListener('popstate', onPopState)
  if (shareToken.value) {
    // Публичная страница: без сессии, ShareView грузится сам
    loading.value = false
    return
  }
  showAdmin.value = location.pathname === '/admin'
  showAccount.value = location.pathname === '/account'
  if (getToken()) {
    try {
      user.value = await api.me() // восстановление сессии после reload
      if (!showAdmin.value) {
        await loadLists()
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
  <!-- Публичная страница /s/<token> — без сессии -->
  <ShareView v-if="shareToken" :token="shareToken" />

  <!-- Экран входа / регистрации -->
  <template v-else-if="!user">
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

    <!-- Списки: переключение и управление -->
    <div class="mb-4 flex flex-wrap items-center gap-2">
      <select :value="activeListId ?? ''" @change="setActiveList(Number($event.target.value))"
              class="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none
                     focus:border-indigo-500 dark:border-slate-800 dark:bg-slate-900">
        <option v-for="l in lists" :key="l.id" :value="l.id">{{ l.name }}</option>
      </select>
      <button @click="createList" title="Создать список"
              class="rounded-lg bg-white px-3 py-2 text-sm shadow-sm transition hover:shadow dark:bg-slate-900">
        + список
      </button>
      <button v-if="activeListId" @click="renameList" title="Переименовать список"
              class="rounded-lg bg-white px-3 py-2 text-sm shadow-sm transition hover:shadow dark:bg-slate-900">
        Переименовать
      </button>
      <!-- Кнопка удаления скрыта при единственном списке (API всё равно отдаёт 400 — двойная защита) -->
      <button v-if="activeListId && lists.length > 1" @click="removeList" title="Удалить список"
              class="rounded-lg bg-white px-3 py-2 text-sm shadow-sm transition hover:text-red-600 dark:bg-slate-900">
        Удалить
      </button>
      <button v-if="activeListId" @click="openShare(currentList)" title="Поделиться списком"
              class="rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-indigo-500">
        Поделиться
      </button>
    </div>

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

    <!-- Модалка шаринга -->
    <div v-if="shareModal" class="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4"
         @click.self="closeShare">
      <div class="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl dark:bg-slate-900">
        <h2 class="mb-4 text-lg font-semibold">Доступ по ссылке: {{ shareModal.name }}</h2>

        <p v-if="shareModalError" class="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
          {{ shareModalError }}
        </p>

        <!-- Уже расшарен: ссылка, режим, остановка, обновление -->
        <template v-if="shareInfo">
          <p class="mb-2 text-sm text-slate-500">Ссылка ({{ shareInfo.share_mode === 'edit' ? 'можно редактировать' : 'только просмотр' }}):</p>
          <div class="mb-4 flex gap-2">
            <input readonly :value="shareUrl"
                   class="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none dark:border-slate-800 dark:bg-slate-800">
            <button @click="copyLink"
                    class="rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-indigo-500">
              {{ linkCopied ? 'Скопировано' : 'Копировать' }}
            </button>
          </div>

          <p class="mb-2 text-sm text-slate-500">Режим доступа:</p>
          <div class="mb-4 flex gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            <button v-for="m in ['view', 'edit']" :key="m" @click="changeShareMode(m)"
                    class="flex-1 rounded-md px-3 py-1.5 text-sm transition"
                    :class="shareInfo.share_mode === m ? 'bg-indigo-600 text-white' : 'hover:bg-white dark:hover:bg-slate-700'">
              {{ m === 'view' ? 'Только просмотр' : 'Можно редактировать' }}
            </button>
          </div>

          <div class="flex flex-wrap gap-2">
            <button @click="refreshLink" title="Старая ссылка перестанет работать"
                    class="rounded-lg bg-white px-3 py-2 text-sm shadow-sm transition hover:shadow dark:bg-slate-800">
              Обновить ссылку
            </button>
            <button @click="stopShare"
                    class="rounded-lg bg-white px-3 py-2 text-sm shadow-sm transition hover:text-red-600 dark:bg-slate-800">
              Остановить доступ
            </button>
            <button @click="closeShare"
                    class="ml-auto rounded-lg px-3 py-2 text-sm text-slate-500 transition hover:text-slate-700">
              Закрыть
            </button>
          </div>
        </template>

        <!-- Не расшарен: выбор режима при создании -->
        <template v-else>
          <p class="mb-3 text-sm text-slate-500">Режим доступа по ссылке:</p>
          <div class="mb-4 space-y-2 text-sm">
            <label class="flex cursor-pointer items-center gap-2">
              <input type="radio" value="view" v-model="shareMode" class="accent-indigo-600">
              Только просмотр
            </label>
            <label class="flex cursor-pointer items-center gap-2">
              <input type="radio" value="edit" v-model="shareMode" class="accent-indigo-600">
              Можно редактировать
            </label>
          </div>
          <div class="flex gap-2">
            <button @click="startShare"
                    class="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-indigo-500">
              Создать ссылку
            </button>
            <button @click="closeShare"
                    class="rounded-lg bg-white px-4 py-2 text-sm shadow-sm transition hover:shadow dark:bg-slate-800">
              Отмена
            </button>
          </div>
        </template>
      </div>
    </div>
  </div>
</template>