import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { createVuetify } from 'vuetify'
import 'vuetify/styles'
import '@mdi/font/css/materialdesignicons.css'
import './styles.css'
import App from './App.vue'
import { router } from './router'
import { installErrorReporting } from './services/errors'

// Chart series colours (series1/series2) are checked with the dataviz palette validator for each mode.
const vuetify = createVuetify({
  theme: {
    defaultTheme: localStorage.getItem('theme') === 'light' ? 'light' : 'dark',
    themes: {
      dark: {
        dark: true,
        colors: {
          background: '#0F1623',
          surface: '#182131',
          'surface-bright': '#212C3F',
          'surface-light': '#1F2A3C',
          'surface-variant': '#2A3649',
          'on-surface-variant': '#E6EAF0',
          nav: '#0A0F18',
          primary: '#FF3B52',
          secondary: '#2C3A4F',
          error: '#FF5C72',
          warning: '#F5A524',
          success: '#2DD47F',
          info: '#4C9AFF',
          series1: '#FF3B52',
          series2: '#4C9AFF',
        },
      },
      light: {
        dark: false,
        colors: {
          background: '#F4F6F9',
          surface: '#FFFFFF',
          nav: '#FFFFFF',
          primary: '#C62828',
          secondary: '#263238',
          series1: '#C62828',
          series2: '#1E6FD9',
        },
      },
    },
  },
  defaults: {
    VTextField: { variant: 'outlined', density: 'comfortable' },
    VCard: { variant: 'flat', rounded: 'lg' },
    VBtn: { rounded: 'lg' },
    // Phones: table rows become stacked label/value cards instead of a sideways-scrolling grid.
    VDataTable: { mobileBreakpoint: 'sm' },
    VDataTableVirtual: { mobileBreakpoint: 'sm' },
  },
})

const app = createApp(App).use(createPinia()).use(router).use(vuetify)
// v-reveal: an error message scrolls itself into view when it appears (dialogs scroll on phones).
app.directive('reveal', {
  mounted: (el: HTMLElement) => el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }),
})
installErrorReporting(app)
app.mount('#app')
