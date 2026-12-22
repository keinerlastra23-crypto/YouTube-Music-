// ==UserScript==
// @name         YouTube Music Background Helper (iOS / Orion)
// @namespace    https://github.com/your-username/youtube-music-ios
// @version      1.0.0
// @author       Customized with ChatGPT; based on rxliuli's YouTube Music Background Play
// @description  Reduces YouTube Music's page-visibility background pauses on iOS browsers.
// @license      GPL-3.0-only
// @match        https://music.youtube.com/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(() => {
    'use strict';

    /*
     * LIMITACIÓN DE iOS:
     * Este script no puede evitar que iOS suspenda Orion,
     * controlar las políticas de audio del sistema ni garantizar
     * reproducción con la pantalla bloqueada.
     */

    const DEBUG = false;

    const log = (...args) => {
        if (DEBUG) {
            console.debug('[YTM Background Helper]', ...args);
        }
    };

    // Permite modificar propiedades cuando el navegador lo admite.
    function overrideGetter(object, property, getter) {
        try {
            const descriptor =
                Object.getOwnPropertyDescriptor(object, property);

            if (descriptor && descriptor.configurable === false) {
                log(`${property} cannot be overridden`);
                return false;
            }

            Object.defineProperty(object, property, {
                configurable: true,
                enumerable: descriptor
                    ? descriptor.enumerable
                    : true,
                get: getter
            });

            return true;
        } catch (error) {
            log(`Could not override ${property}`, error);
            return false;
        }
    }

    // Mantiene la página informada de que continúa visible.
    overrideGetter(document, 'hidden', () => false);

    overrideGetter(document, 'webkitHidden', () => false);

    overrideGetter(
        document,
        'visibilityState',
        () => 'visible'
    );

    overrideGetter(
        document,
        'webkitVisibilityState',
        () => 'visible'
    );

    // Evita que algunas comprobaciones de YouTube
    // detecten que la pestaña perdió el foco.
    try {
        const originalHasFocus = document.hasFocus.bind(document);

        document.hasFocus = () => {
            try {
                return (
                    originalHasFocus() ||
                    document.visibilityState === 'visible'
                );
            } catch {
                return true;
            }
        };
    } catch (error) {
        log('Could not override hasFocus', error);
    }

    // Evita que los listeners de la página reaccionen
    // a determinados eventos de cambio de visibilidad.
    document.addEventListener(
        'visibilitychange',
        (event) => {
            event.stopImmediatePropagation();
        },
        true
    );

    document.addEventListener(
        'webkitvisibilitychange',
        (event) => {
            event.stopImmediatePropagation();
        },
        true
    );

    // Detecta los elementos de vídeo de YouTube Music.
    // No modifica pause(), play() ni los controles del usuario.
    const watchedVideos = new WeakSet();

    function watchVideo(video) {
        if (
            !(video instanceof HTMLVideoElement) ||
            watchedVideos.has(video)
        ) {
            return;
        }

        watchedVideos.add(video);

        video.addEventListener('play', () => {
            log('Playback started');
        });

        video.addEventListener('pause', () => {
            log('Playback paused');
        });

        video.addEventListener('error', () => {
            log('Media element error');
        });

        log('Watching YouTube Music media element');
    }

    // Busca vídeos dentro de un elemento o documento.
    function scan(root) {
        if (
            !root ||
            typeof root.querySelectorAll !== 'function'
        ) {
            return;
        }

        if (root instanceof HTMLVideoElement) {
            watchVideo(root);
        }

        root.querySelectorAll('video').forEach(watchVideo);
    }

    // Observa nuevos elementos que YouTube Music agrega
    // dinámicamente a la página.
    function startVideoObserver() {
        if (!document.documentElement) {
            requestAnimationFrame(startVideoObserver);
            return;
        }

        scan(document);

        const observer = new MutationObserver((records) => {
            for (const record of records) {
                for (const node of record.addedNodes) {
                    if (node.nodeType === Node.ELEMENT_NODE) {
                        scan(node);
                    }
                }
            }
        });

        observer.observe(document.documentElement, {
            childList: true,
            subtree: true
        });

        log('Initialized');
    }

    startVideoObserver();

})();
