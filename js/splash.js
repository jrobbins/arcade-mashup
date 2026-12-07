(() => {
  'use strict';

  const { DEFAULT_SLIDE_DURATION_SEC, DEFAULT_TRANSITION_DURATION_SEC } = window.ArcadeMashup;

  window.ArcadeMashup.slides.splash = {
    id: 'splash',
    title: 'Welcome to',
    duration: DEFAULT_SLIDE_DURATION_SEC,
    transition: 'slide-from-right',
    transitionDuration: DEFAULT_TRANSITION_DURATION_SEC,
    stateVarName: null,

    mount(mainEl) {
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
          <h1 class="splash-heading">Playable Arcade<br />Mashup</h1>
          <p class="splash-subtitle">No matter what happens, just keep playing</p>
          <div class="splash-controls">
            <div>Controls:</div>
            <div class="splash-controls-row">Move: Arrow keys, ASWD, or both.</div>
            <div class="splash-controls-row">Action: Spacebar</div>
            <div class="splash-controls-row">Pause: P</div>
          </div>
        </div>
      `;

      return {
        update() {},
        render() {},
        unmount() {}
      };
    }
  };
})();
