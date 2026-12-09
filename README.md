# Jurassic Portal (dinoviaje-vr)

**Demo en línea:** [https://paualba.github.io/dinoviaje-vr/](https://paualba.github.io/dinoviaje-vr/) (no requiere instalación)

Experiencia de realidad virtual y aumentada para navegador: un recorrido por un museo de dinosaurios por las eras Triásico, Jurásico y Cretácico, con fichas de cada especie y narración por voz.

## Características

- Modo **VR inmersivo** y **AR con passthrough** mediante WebXR.
- Teletransportación con controladores y fundido a negro entre estaciones.
- Modelo 3D del museo en formato `.glb` y fichas ilustradas por especie (`pantallas/`).
- Narración con Web Speech API y efectos de sonido sintetizados, sin archivos de audio.
- Interfaz con estilo de madera y pergamino.

## Stack

JavaScript (ES modules), Three.js, WebXR, glTF.

## Ejecutar en local

WebXR requiere HTTPS o `localhost`:

```bash
npx serve .
```

Abre la URL en un navegador compatible con WebXR (por ejemplo, el de unas Meta Quest) y pulsa el botón de VR o AR.

## Estructura

- `index.html`: interfaz y estilos.
- `app.js`: escena, controles XR, audio y narración.
- `museo.glb`: modelo del museo.
- `pantallas/`: imágenes de las fichas.
