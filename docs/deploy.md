# Guía de publicación

> En construcción: la guía completa se escribe en la T57 de la spec 002.

## Pendiente: poner la dirección real de Render en `vercel.json`

`frontend/vercel.json` reenvía `/api/*` a una dirección **de ejemplo**:

```
https://cambiar-por-la-url-de-render.invalid
```

Los dominios `.invalid` no pueden existir. Así, si se publicara la web sin
cambiarla, la app no conectaría, pero la contraseña tampoco llegaría a nadie.

Cuando Render entregue la dirección del núcleo, reemplaza solo esa parte, sin
barra final y conservando `/api/:path*`:

```json
"destination": "https://<servicio>.onrender.com/api/:path*"
```

El cambio va en la rama de la fase 6, con pull request y CI en verde, **antes**
de publicar la web en Vercel. La dirección no es secreta.
