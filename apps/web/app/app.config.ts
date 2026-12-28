export default defineAppConfig({
  ui: {
    // brand palette (decision 0029): gold primary, velvet secondary,
    // velvet-tinted neutrals; the scales live in assets/css/main.css
    colors: {
      primary: 'beacon',
      secondary: 'velvet',
      neutral: 'mist'
    },
    icons: {
      loading: 'i-lucide-loader-circle',
      close: 'i-lucide-x',
      check: 'i-lucide-check',
      chevronDown: 'i-lucide-chevron-down',
      chevronRight: 'i-lucide-chevron-right',
      arrowLeft: 'i-lucide-arrow-left',
      arrowRight: 'i-lucide-arrow-right'
    },
    button: {
      slots: {
        base: 'cursor-pointer rounded-md font-semibold tracking-[-0.01em] transition-colors disabled:cursor-not-allowed aria-disabled:cursor-not-allowed',
        leadingIcon: 'shrink-0',
        trailingIcon: 'shrink-0'
      },
      variants: {
        block: {
          true: {
            base: 'w-full justify-center',
            trailingIcon: 'ms-0'
          }
        }
      },
      compoundVariants: [
        {
          // bright gold with dark text in both modes: light mode's primary
          // is a deep gold for legible text, which is too dark for a button
          color: 'primary',
          variant: 'solid',
          class: 'text-velvet-950 bg-beacon-400 hover:bg-beacon-300 active:bg-beacon-300 disabled:bg-beacon-400 aria-disabled:bg-beacon-400 outline-beacon-400/40'
        }
      ],
      defaultVariants: {
        color: 'primary',
        variant: 'solid'
      }
    },
    badge: {
      slots: {
        base: 'rounded-sm font-semibold tracking-[0.08em] uppercase'
      },
      defaultVariants: {
        variant: 'subtle'
      }
    },
    card: {
      slots: {
        root: 'rounded-xl border border-rule bg-paper shadow-none ring-0',
        header: 'border-b border-rule',
        footer: 'border-t border-rule'
      }
    },
    input: {
      slots: {
        root: 'rounded-md',
        base: 'font-medium'
      }
    },
    modal: {
      slots: {
        content: 'rounded-xl border border-rule bg-paper shadow-ledger'
      }
    }
  }
})
