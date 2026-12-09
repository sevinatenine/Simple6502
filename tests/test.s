; ---------- zero page / RAM scratch ----------
FAIL_NUM  = $00
RESULT    = $01      ; $FF = pass, $EE = fail
IRQ_COUNT = $02
PTR1      = $40      ; -> $0310
PTR2      = $44      ; -> $0310
BITVAL    = $50

; ---------- check macros (X = test number on failure) ----------
.macro EXPECT_A val, n
    CMP #val
    BEQ :+
    LDX #n
    JMP fail
:
.endmacro

.macro NEED_EQ n
    BEQ :+
    LDX #n
    JMP fail
:
.endmacro
.macro NEED_NE n
    BNE :+
    LDX #n
    JMP fail
:
.endmacro
.macro NEED_CS n
    BCS :+
    LDX #n
    JMP fail
:
.endmacro
.macro NEED_CC n
    BCC :+
    LDX #n
    JMP fail
:
.endmacro
.macro NEED_MI n
    BMI :+
    LDX #n
    JMP fail
:
.endmacro
.macro NEED_PL n
    BPL :+
    LDX #n
    JMP fail
:
.endmacro
.macro NEED_VS n
    BVS :+
    LDX #n
    JMP fail
:
.endmacro
.macro NEED_VC n
    BVC :+
    LDX #n
    JMP fail
:
.endmacro

.segment "CODE"
reset:
    SEI
    CLD
    LDX #$FF
    TXS
    LDA #0
    STA FAIL_NUM
    STA RESULT
    STA IRQ_COUNT

    ; pointers used by indirect tests
    LDA #$10
    STA PTR1
    STA PTR2
    LDA #$03
    STA PTR1+1
    STA PTR2+1

; ---- 1: load flags ----
    LDA #$00
    NEED_EQ 1
    LDA #$80
    NEED_MI 1
    LDA #$7F
    NEED_PL 1
    NEED_NE 1

; ---- 2: ADC signed overflow ($50+$50) ----
    CLC
    LDA #$50
    ADC #$50
    NEED_VS 2
    NEED_MI 2
    NEED_CC 2
    EXPECT_A $A0, 2

; ---- 3: ADC carry out ----
    CLC
    LDA #$FF
    ADC #$01
    NEED_CS 3
    NEED_EQ 3
    NEED_VC 3
    EXPECT_A $00, 3
    SEC                 ; carry in
    LDA #$10
    ADC #$10
    EXPECT_A $21, 3

; ---- 4: SBC ----
    SEC
    LDA #$50
    SBC #$30
    NEED_CS 4
    EXPECT_A $20, 4
    SEC
    LDA #$30
    SBC #$50
    NEED_CC 4           ; borrow
    EXPECT_A $E0, 4
    SEC
    LDA #$50
    SBC #$B0
    NEED_VS 4
    EXPECT_A $A0, 4

; ---- 5: logic ----
    LDA #$F0
    AND #$3C
    EXPECT_A $30, 5
    ORA #$03
    EXPECT_A $33, 5
    EOR #$FF
    EXPECT_A $CC, 5

; ---- 6: shifts / rotates ----
    LDA #$81
    ASL A
    NEED_CS 6
    EXPECT_A $02, 6
    LSR A
    NEED_CC 6
    EXPECT_A $01, 6
    SEC
    ROL A
    NEED_CC 6
    EXPECT_A $03, 6
    SEC
    ROR A
    NEED_CS 6
    EXPECT_A $81, 6

; ---- 7: inc / dec ----
    LDX #$FF
    INX
    NEED_EQ 7
    DEX
    NEED_MI 7
    LDY #$01
    DEY
    NEED_EQ 7
    INY
    CPY #$01
    NEED_EQ 7
    LDA #$7F
    STA $10
    INC $10
    LDA $10
    EXPECT_A $80, 7
    DEC $10
    LDA $10
    EXPECT_A $7F, 7

; ---- 8: transfers & stack ----
    LDA #$42
    TAX
    TAY
    LDA #$00
    TXA
    EXPECT_A $42, 8
    LDA #$00
    TYA
    EXPECT_A $42, 8
    LDX #$F0
    TXS
    LDX #$00
    TSX
    CPX #$F0
    NEED_EQ 8
    LDX #$FF
    TXS
    LDA #$AA
    PHA
    LDA #$00
    PLA
    EXPECT_A $AA, 8
    SEC
    PHP
    CLC
    PLP
    NEED_CS 8

; ---- 9: addressing modes ----
    LDA #$11            ; zp
    STA $20
    LDA #$00
    LDA $20
    EXPECT_A $11, 9

    LDX #$05            ; zp,x
    LDA #$22
    STA $20,X
    LDA $25
    EXPECT_A $22, 9

    LDA #$33            ; abs
    STA $0300
    LDA #$00
    LDA $0300
    EXPECT_A $33, 9

    LDX #$03            ; abs,x
    LDA #$44
    STA $0300,X
    LDA $0303
    EXPECT_A $44, 9

    LDY #$04            ; abs,y
    LDA #$55
    STA $0300,Y
    LDA $0304
    EXPECT_A $55, 9

    LDX #$FF            ; abs,x page cross -> $03FF
    LDA #$5A
    STA $0300,X
    LDA #$00
    LDA $0300,X
    EXPECT_A $5A, 9

    LDX #$04            ; (zp,x) via $44 -> $0310
    LDA #$66
    STA (PTR1,X)
    LDA $0310
    EXPECT_A $66, 9

    LDY #$02            ; (zp),y -> $0312
    LDA #$77
    STA (PTR1),Y
    LDA #$00
    LDA (PTR1),Y
    EXPECT_A $77, 9
    LDA $0312
    EXPECT_A $77, 9

; ---- 10: compares ----
    LDA #$40
    CMP #$40
    NEED_EQ 10
    NEED_CS 10
    CMP #$41
    NEED_CC 10
    NEED_MI 10
    CMP #$3F
    NEED_CS 10
    NEED_NE 10
    LDX #$05
    CPX #$05
    NEED_EQ 10
    LDY #$05
    CPY #$06
    NEED_CC 10

; ---- 11: BIT ----
    LDA #$C0
    STA BITVAL
    LDA #$01
    BIT BITVAL
    NEED_EQ 11          ; $01 & $C0 = 0
    NEED_MI 11          ; bit 7 of memory
    NEED_VS 11          ; bit 6 of memory

; ---- 12: loop (10 * 3 = 30) ----
    LDX #10
    LDA #0
    CLC
sumloop:
    ADC #3
    DEX
    BNE sumloop
    EXPECT_A 30, 12

; ---- 13: JSR / RTS (nested) ----
    LDA #$00
    JSR outer
    EXPECT_A $11, 13

; ---- 14: JMP indirect ----
    LDA #<jmptarget
    STA $0320
    LDA #>jmptarget
    STA $0321
    JMP ($0320)
    LDX #14
    JMP fail
jmptarget:

; ---- 15: BRK / RTI ----
    LDA #$00
    STA IRQ_COUNT
    BRK
    NOP                 ; BRK signature byte, skipped by RTI
    LDA IRQ_COUNT
    EXPECT_A 1, 15

; ---------- all passed ----------
    LDA #$FF
    STA RESULT
done:
    JMP done

fail:
    STX FAIL_NUM
    LDA #$EE
    STA RESULT
fail_loop:
    JMP fail_loop

outer:
    JSR inner
    CLC
    ADC #$01
    RTS
inner:
    LDA #$10
    RTS

nmi:
    RTI

irq:
    INC IRQ_COUNT
    RTI

.segment "VECTORS"
    .word nmi
    .word reset
    .word irq