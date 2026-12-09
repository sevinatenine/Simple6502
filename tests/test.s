.segment "CODE"
reset:
    LDA #$50
    CLC
    ADC #$50
done:
    JMP done

nmi:
irq:
    RTI

.segment "VECTORS"
    .word nmi
    .word reset
    .word irq