
// ==UserScript==
// @name         YouTube Music Background Helper iOS
// @namespace    https://github.com/keinerlastra23-crypto
// @version      2.0.0
// @description  Reduce background playback interruptions on iOS Orion
// @author       Keiner Daniel
// @match        https://music.youtube.com/*
// @run-at       document-start
// @sandbox      raw
// @grant        none
// ==/UserScript==

(() => {
    'use strict';

    const TAG = '[YTM Background 2.0]';
    const log = (...args) => console.info(TAG, ...args);

    // Recover native visibility getters before overriding them.
    const hiddenDescriptor =
        Object.getOwnPropertyDescriptor(
            Document.prototype, 'hidden'
        );

    const visibilityDescriptor =
        Object.getOwnPropertyDescriptor(
            Document.prototype, 'visibilityState'
        );

    const getNativeHidden = () => {
        try {
            return hiddenDescriptor?.get
                ? hiddenDescriptor.get.call(document)
                : false;
        } catch {
            return false;
        }
    };

    // Prevent YouTube from detecting background visibility.
    function override(object, property, getter) {
        try {
            Object.defineProperty(object, property, {
                configurable: true,
                get: getter
            });
            return true;
        } catch (error) {
            log('Override failed:', property, error);
            return false;
        }
    }

    override(document, 'hidden', () => false);
    override(document, 'webkitHidden', () => false);
    override(document, 'visibilityState', () => 'visible');
    override(document, 'webkitVisibilityState', () => 'visible');

    try {
        document.hasFocus = () => true;
    } catch (error) {
        log('Focus override unavailable', error);
    }

    // Block background visibility notifications before
    // YouTube's own listeners receive them.
    const originalAdd = EventTarget.prototype.addEventListener;
    const originalRemove = EventTarget.prototype.removeEventListener;

    const blockedEvents = new Set([
        'visibilitychange',
        'webkitvisibilitychange'
    ]);

    const listenerMap = new WeakMap();

    function isProtectedTarget(target, type) {
        if (target !== window && target !== document) {
            return false;
        }

        return blockedEvents.has(type) ||
            (target === window && type === 'blur');
    }

    EventTarget.prototype.addEventListener = function (
        type, listener, options
    ) {
        if (!listener || !isProtectedTarget(this, type)) {
            return originalAdd.call(this, type, listener, options);
        }

        let targetMap = listenerMap.get(this);

        if (!targetMap) {
            targetMap = new Map();
            listenerMap.set(this, targetMap);
        }

        const capture = typeof options === 'boolean'
            ? options
            : !!options?.capture;

        const key = `${type}:${capture}`;

        let eventMap = targetMap.get(key);

        if (!eventMap) {
            eventMap = new Map();
            targetMap.set(key, eventMap);
        }

        let wrapped = eventMap.get(listener);

        if (!wrapped) {
            wrapped = function (event) {
                // Only suppress background-related notifications.
                if (getNativeHidden()) {
                    return;
                }

                if (typeof listener === 'function') {
                    return listener.call(this, event);
                }

                return listener.handleEvent.call(listener, event);
            };

            eventMap.set(listener, wrapped);
        }

        return originalAdd.call(this, type, wrapped, options);
    };

    EventTarget.prototype.removeEventListener = function (
        type, listener, options
    ) {
        if (!listener || !isProtectedTarget(this, type)) {
            return originalRemove.call(this, type, listener, options);
        }

        const capture = typeof options === 'boolean'
            ? options
            : !!options?.capture;

        const key = `${type}:${capture}`;
        const wrapped = listenerMap.get(this)?.get(key)?.get(listener);

        return originalRemove.call(
            this, type, wrapped || listener, options
        );
    };

    // Early capture fallback for listeners registered before
    // the interception layer.
    const stopBackgroundEvent = event => {
        if (getNativeHidden()) {
            event.stopImmediatePropagation();
        }
    };

    originalAdd.call(
        window, 'visibilitychange', stopBackgroundEvent, true
    );

    originalAdd.call(
        window, 'webkitvisibilitychange', stopBackgroundEvent, true
    );

    originalAdd.call(
        window, 'blur', stopBackgroundEvent, true
    );

    // Observe the actual media element without modifying
    // play(), pause(), or user playback controls.
    const watched = new WeakSet();

    function watchVideo(video) {
        if (!(video instanceof HTMLVideoElement) ||
            watched.has(video)) return;

        watched.add(video);

        for (const event of [
            'play', 'playing', 'pause',
            'waiting', 'stalled', 'ended', 'error'
        ]) {
            video.addEventListener(event, () => {
                log('Media event:', event, {
                    paused: video.paused,
                    readyState: video.readyState,
                    networkState: video.networkState,
                    nativeHidden: getNativeHidden()
                });
            });
        }

        log('Media element detected');
    }

    function scan(root) {
        if (!root?.querySelectorAll) return;

        if (root instanceof HTMLVideoElement) {
            watchVideo(root);
        }

        root.querySelectorAll('video').forEach(watchVideo);
    }

    function initialize() {
        if (!document.documentElement) {
            requestAnimationFrame(initialize);
            return;
        }

        scan(document);

        const observer = new MutationObserver(records => {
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

        log('Initialized successfully');
    }

    initialize();

    log('Background protection active');
})();
