import { defineConfig } from '@pandacss/dev';
import { createPreset } from '@park-ui/panda-preset';
import { theme } from './src/theme';
import amber from '@park-ui/panda-preset/colors/amber';
import blue from '@park-ui/panda-preset/colors/blue';
import green from '@park-ui/panda-preset/colors/green';
import slate from '@park-ui/panda-preset/colors/slate';

const config = defineConfig({
  preflight: true,

  hash: {
    className: true,
    cssVar: false
  },

  presets: [
    '@pandacss/preset-base',
    createPreset({
      accentColor: blue,
      grayColor: slate,
      radius: 'xl'
    })
  ],

  include: ['./src/**/*.{js,jsx,ts,tsx,astro}'],

  exclude: [],

  theme: {
    extend: {
      ...theme,
      tokens: {
        ...theme.tokens,
        colors: { ...theme.tokens?.colors, amber: amber.tokens, green: green.tokens }
      },
      semanticTokens: {
        ...theme.semanticTokens,
        colors: {
          ...theme.semanticTokens?.colors,
          amber: amber.semanticTokens,
          green: green.semanticTokens
        }
      }
    }
  },

  jsxFramework: 'react',

  outdir: './styled-system',

  importMap: {
    css: 'styled-system/css',
    recipes: 'styled-system/recipes',
    patterns: 'styled-system/patterns',
    jsx: 'styled-system/jsx'
  },

  conditions: {
    extend: {
      dark: ['&.dark, .dark &'],
      light: ['&.light, .light &']
    }
  },

  globalCss: {
    html: {
      colorPalette: 'accent',
      scrollPaddingTop: '16',
      scrollPaddingBottom: {
        base: 'calc(4.5rem + var(--page-bar, 0px) + env(safe-area-inset-bottom))',
        lg: 'calc(1rem + var(--page-bar, 0px))'
      }
    },
    '*:focus-visible': {
      outline: '2px solid token(colors.accent.default)',
      outlineOffset: '2px',
      borderRadius: '2px'
    }
  },

  lightningcss: true
});

export default config;
