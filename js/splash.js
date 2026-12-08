(() => {
  'use strict';

  const {
    DEFAULT_SLIDE_DURATION_SEC,
    DEFAULT_TRANSITION_DURATION_SEC,
    wasAnyKeyPressed
  } = window.ArcadeMashup;

  function createSplashSlide({ id, title, headingHtml }) {
    return {
      id,
      title,
      duration: DEFAULT_SLIDE_DURATION_SEC,
      transition: 'slide-from-right',
      transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
      stateVarName: null,

      mount(mainEl) {
        let started = false;

        mainEl.innerHTML = `
          <svg class="splash-svg" viewBox="0 0 1000 595" preserveAspectRatio="none" aria-hidden="true">
            <line x1="0" y1="60" x2="1000" y2="60" stroke="#0097A7" stroke-width="1" vector-effect="non-scaling-stroke" />
            <line x1="0" y1="417" x2="1000" y2="417" stroke="#0097A7" stroke-width="1" vector-effect="non-scaling-stroke" />
            <line x1="0" y1="535" x2="1000" y2="535" stroke="#0097A7" stroke-width="1" vector-effect="non-scaling-stroke" />
            <line x1="939" y1="0" x2="939" y2="595" stroke="#0097A7" stroke-width="1" vector-effect="non-scaling-stroke" />
            <line x1="778" y1="0" x2="778" y2="60" stroke="#0097A7" stroke-width="1" vector-effect="non-scaling-stroke" />
            <line x1="778" y1="417" x2="778" y2="595" stroke="#0097A7" stroke-width="1" vector-effect="non-scaling-stroke" />
            <line x1="242" y1="595" x2="832" y2="6" stroke="#0097A7" stroke-width="1" vector-effect="non-scaling-stroke" />
          </svg>
          <div class="splash-content">
            <h1 class="splash-heading">${headingHtml}</h1>
            <p class="splash-subtitle">Press any key to start</p>
            <div class="splash-controls">
              <div>Controls:</div>
              <div class="splash-controls-row">Move: Arrow keys, ASWD, or both.</div>
              <div class="splash-controls-row">Action: Spacebar</div>
              <div class="splash-controls-row">Pause: P</div>
            </div>
          </div>
        `;

        return {
          update() {
            if (wasAnyKeyPressed()) {
              started = true;
            }
          },
          getProgress() {
            return { progress: started ? 1 : 0, completed: started };
          },
          render() {},
          unmount() {}
        };
      }
    };
  }

  window.ArcadeMashup.slides.splash = createSplashSlide({
    id: 'splash',
    title: 'Main series',
    headingHtml: 'Playable Arcade<br />Mashup'
  });

  window.ArcadeMashup.slides.splashClassics = createSplashSlide({
    id: 'splash-classics',
    title: 'More classics',
    headingHtml: 'Classic arcade<br />games'
  });

  window.ArcadeMashup.slides.splashMashups = createSplashSlide({
    id: 'splash-mashups',
    title: 'Crazy mashups',
    headingHtml: 'Arcade game<br />mashups'
  });
})();
