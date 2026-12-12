// =============================================================================
// config.js - Configuracion opcional de la nube.
// La bitacora SIEMPRE guarda en el dispositivo y funciona sin internet. Ademas,
// cuando hay conexion, copia los cambios al proveedor elegido aca:
//   'servidor' = un servicio propio (no incluido en esta plantilla).
//   'none'     = solo el dispositivo, sin copiar a ningun lado.
// Si el proveedor no responde la app no se rompe: sigue local y el indicador
// de arriba dice "Local" (cuando sincroniza dice "Cloud").
// =============================================================================
window.LAFITNESS_CONFIG = {
  appId: 'ride84-coach',

  cloud: {
    provider: 'none',        // 'servidor' | 'none' | 'supabase' | 'firebase'
    syncId: '',              // mismo valor en todos tus dispositivos

    // Servicio propio de la PC. url vacia = el mismo sitio desde el que se abre la app.
    servidor: {
      url: '',               // solo si la app y el servicio estan en direcciones distintas
      token: ''              // opcional: clave que el servidor exige
    },

    // Supabase: Project Settings > API.
    supabase: {
      url: '',               // ej. 'https://xxxx.supabase.co'
      anonKey: ''
    },

    // Firebase: Project settings > Your apps > SDK setup and configuration.
    firebase: {
      apiKey: '',
      authDomain: '',
      projectId: '',
      appId: '',
      anonymousAuth: true    // requiere activar "Anonymous" en Authentication
    }
  }
};
