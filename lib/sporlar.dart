import 'package:flutter/material.dart';

/// Uygulamadaki sporlar (sıra ana ekrandaki düğmelerin sırasıdır).
class SporTuru {
  final String kod;
  final String ad;
  final IconData ikon;
  const SporTuru(this.kod, this.ad, this.ikon);
}

const List<SporTuru> sporlar = [
  SporTuru('futbol', 'Futbol', Icons.sports_soccer),
  SporTuru('basketbol', 'Basketbol', Icons.sports_basketball),
  SporTuru('tenis', 'Tenis', Icons.sports_tennis),
  SporTuru('at', 'At Yarışı', Icons.emoji_events_outlined),
];

SporTuru sporBul(String kod) => sporlar.firstWhere((s) => s.kod == kod, orElse: () => sporlar.first);
