# Pruebas extremo a extremo

Playwright contra el entorno levantado con `make up`.

> **Estado: configurado, sin ejecutar.** Requiere descargar los navegadores y
> se incorporará a la integración continua en la fase 5. No se declara como
> verificado nada que no se haya ejecutado.

```bash
npm run install-browsers --workspace=@metrocal/e2e
make up
npm run test --workspace=@metrocal/e2e
```

Perfiles: escritorio (Chrome) y móvil (Pixel 7). La captura en campo es
móvil, de modo que se prueba en un perfil de teléfono real, no solo en una
ventana estrecha.
