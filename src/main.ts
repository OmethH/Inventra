import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { createVuetify } from 'vuetify'
import 'vuetify/styles'
import '@mdi/font/css/materialdesignicons.css'
import App from './App.vue'
import { router } from './router'
import { installErrorReporting } from './services/errors'

const vuetify = createVuetify({
  theme: {
    defaultTheme: 'light',
    themes: { light: { colors: { primary: '#C62828', secondary: '#263238' } } },
  },
  defaults: { VTextField: { variant: 'outlined', density: 'comfortable' } },
})

const app = createApp(App).use(createPinia()).use(router).use(vuetify)
installErrorReporting(app)
app.mount('#app')
