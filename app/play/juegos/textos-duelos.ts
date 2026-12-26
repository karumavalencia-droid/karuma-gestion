// Textos de los duelos (requeridos: es, en, zh). Las traducciones extendidas
// del prototipo de ChatGPT están en ../i18n-ext.ts.
import type { Tri } from "../i18n";

export const TXT: Record<string, Tri> = {
  palillos: ["Duelo de palillos", "Chopstick duel", "筷子大战"],
  palillosD: ["Móvil sobre la mesa. Toca el sushi de tu mitad y evita los chiles. 20 segundos.", "Phone flat on the table. Tap the sushi on your half and avoid the chillies. 20 seconds.", "手机平放在桌上，各自点自己半场的寿司，避开辣椒。20秒一局。"],
  duelo: ["Duelo de sushi", "Sushi clash", "寿司对决"],
  dueloD: ["Toca tu zona cuando salga el sushi. Si te adelantas o sale una bomba, punto para el rival. Gana quien llegue a 5.", "Tap your side when the sushi appears. Tap too early or on a bomb and your rival scores. First to 5 wins.", "寿司一出现就拍自己的色块。抢跑或拍到炸弹，对方得分。先到5分获胜。"],
  dosJug: ["Duelo cara a cara", "Face-to-face duel", "双人对决 · 面对面"],
  vsCpu: ["Contra la máquina", "Play vs the phone", "单人挑战 · 对战电脑"],
  plano: ["Para dos: poned el móvil en la mesa, uno en cada extremo.", "For two: lay the phone flat, one of you at each end.", "双人玩法：手机平放，两人各守一端。"],
  jugar: ["Jugar", "Play", "开始"],
  revancha: ["Revancha", "Rematch", "再来一局"],
  terminar: ["Otro juego", "Another game", "换个游戏"],
  salir: ["Salir", "Quit", "退出"],
  tocaAqui: ["¡Toca aquí!", "Tap here", "拍这里"],
  espera: ["Espera…", "Wait…", "等一下……"],
  pronto: ["¡Demasiado pronto!", "Too soon!", "抢跑！"],
  listos: ["Listos", "Ready", "准备"],
  tuRojo: ["Tú: la zona de abajo", "You: the bottom pad", "你拍下方色块"],
  empate: ["¡Empate!", "It's a draw!", "平局！"],
  ganaAbajo: ["¡Gana el jugador de abajo!", "Bottom player wins!", "下方玩家获胜！"],
  ganaArriba: ["¡Gana el jugador de arriba!", "Top player wins!", "上方玩家获胜！"],
  ganasTu: ["¡Has ganado!", "You win!", "你赢了！"],
  ganaMovil: ["Gana el móvil. ¿Revancha?", "The phone wins. Rematch?", "电脑赢了，再来一局？"],
};
