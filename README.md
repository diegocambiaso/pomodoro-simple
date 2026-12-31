# pomodoro-simple

Temporizador Pomodoro minimalista en español, construido solo con HTML, CSS y JavaScript puro, y listo para instalarse como aplicación web progresiva (PWA) con funcionamiento sin conexión.

## Características

- Modos **Enfoque** (25 min por defecto) y **Descanso** (5 min por defecto) personalizables entre 1 y 90 minutos.
- Controles de **Iniciar**, **Pausar** y **Reiniciar**, con cuenta regresiva en el título de la pestaña.
- Contador diario de sesiones completadas guardado en `localStorage`, con botón para reiniciarlo a `0`.
- Aviso visual y sonoro suave al finalizar (Web Audio API, sin archivos externos).
- Diseño adaptable a móvil vertical y soporte offline mediante Service Worker (compatible con GitHub Pages en subruta `/pomodoro-simple/`).

## Cómo instalar en Android desde Chrome

1. Abre la aplicación en **Google Chrome** en tu teléfono Android (por ejemplo, la URL publicada en GitHub Pages).
2. Toca el menú de tres puntos (`⋮`) en la esquina superior derecha.
3. Selecciona **Instalar aplicación** o **Añadir a pantalla de inicio**.
4. Confirma tocando **Instalar** o **Añadir**.
5. Abre **Pomodoro** desde el ícono creado en tu pantalla principal; se abrirá a pantalla completa y funcionará incluso sin conexión a internet.
