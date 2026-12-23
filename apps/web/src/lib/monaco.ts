/**
 * Monaco auto-alojado.
 *
 * Por omisión, `@monaco-editor/react` descarga el editor desde el CDN de
 * jsDelivr en tiempo de ejecución: inaceptable para una plataforma de
 * laboratorio que debe funcionar sin salida a internet. Aquí se registra la
 * copia local (empaquetada por Vite) y su trabajador web.
 */
// Solo el nucleo del editor: el DSL metrologico es un lenguaje propio y
// no necesita los servicios de TypeScript/JSON/CSS (ahorra ~9 MB).
import * as monaco from 'monaco-editor/editor/editor.api.js';
import editorWorker from 'monaco-editor/editor/editor.worker.start.js?worker';
import { loader } from '@monaco-editor/react';

self.MonacoEnvironment = {
  getWorker() {
    // El DSL metrológico es un lenguaje propio: basta el trabajador base.
    return new editorWorker();
  },
};

loader.config({ monaco });
