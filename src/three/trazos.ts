// Dibujos 2D compartidos: el motor los extruye y la página los usa como boceto
// en SVG. Sin Three.js, para no cargarlo donde solo hace falta la línea.
// Solo comandos absolutos M, L, H, V, Q y Z.

/** Letras «Ctrl» del isotipo oficial (mismos trazos que CtrlHack_03_Cobre_Fiel.svg). */
export const LETRAS = [
  "M860 320H790Q750 320 725 341Q698 364 684 410Q674 438 690 451Q702 462 729 462H807L813 430H746Q720 430 729 407Q737 385 753 364Q766 348 792 348H843Z",
  "M895 333H927L917 360H944L934 385H907L889 426Q885 434 896 434H920L910 462H879Q845 462 852 433L872 385H846L857 360H883Z",
  "M927 462L952 396Q967 360 1009 360H1038L1029 385H1008Q989 385 982 408L962 462Z",
  "M1066 320H1103L1052 462H1016Z",
];

/** Llavero de gato, en un lienzo de 200 × 200. */
export const GATO = {
  cuerpo:
    "M40 112L34 40Q34 27 46 34L78 56Q100 50 122 56L154 34Q166 27 166 40L160 112Q160 168 100 172Q40 168 40 112Z",
  cara: [
    "M66 108Q77 90 88 108Q77 126 66 108Z",
    "M112 108Q123 90 134 108Q123 126 112 108Z",
    "M92 131L108 131L100 141Z",
  ],
  ojal: { x: 148, y: 56, r: 5.5 },
};
