import 'package:flutter/material.dart';
import '../data/repository.dart';
import '../data/leagues.dart';
import '../models.dart';
import '../storage.dart';
import '../widgets/footer.dart';
import '../theme.dart';
import 'analysis.dart';
import 'history.dart';
import 'settings.dart';

class HomeScreen extends StatefulWidget {
  final Repository? repository;
  final List<League>? catalog;

  const HomeScreen({super.key, this.repository, this.catalog});

  @override
  State<HomeScreen> createState() => _HomeScreenState();
}

class _HomeScreenState extends State<HomeScreen> {
  late final Repository _repository;
  List<League> _allLeagues = [];
  List<String> _favoriteSlugs = [];
  
  League? _selectedLeague; // null ise 'Bugün'
  bool _isLoadingLeagues = true;
  
  late Future<List<Match>> _matchesFuture;
  Match? _selectedMatch;
  
  final TextEditingController _searchController = TextEditingController();
  String _searchQuery = '';

  @override
  void initState() {
    super.initState();
    _repository = widget.repository ?? Repository();
    _searchController.addListener(() {
      setState(() {
        _searchQuery = _searchController.text.trim().toLowerCase();
      });
    });
    _initData();
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  Future<void> _initData() async {
    setState(() {
      _isLoadingLeagues = true;
    });

    try {
      final leagues = widget.catalog ?? await LeagueCatalog.load();
      final favs = await AppStorage.instance.favorites();
      
      setState(() {
        _allLeagues = leagues;
        _favoriteSlugs = favs;
        _isLoadingLeagues = false;
      });
      
      _loadMatches();
    } catch (_) {
      setState(() {
        _isLoadingLeagues = false;
        _matchesFuture = Future.value([]);
      });
    }
  }

  void _loadMatches() {
    setState(() {
      _selectedMatch = null;
      if (_selectedLeague == null) {
        _matchesFuture = _repository.today(_allLeagues);
      } else {
        _matchesFuture = _repository.upcoming(_selectedLeague!);
      }
    });
  }

  Future<void> _refreshFavorites() async {
    final favs = await AppStorage.instance.favorites();
    setState(() {
      _favoriteSlugs = favs;
    });
  }

  String _formatDate(DateTime date) {
    final local = date.toLocal();
    final day = local.day.toString().padLeft(2, '0');
    final month = local.month.toString().padLeft(2, '0');
    final year = local.year.toString();
    final hour = local.hour.toString().padLeft(2, '0');
    final minute = local.minute.toString().padLeft(2, '0');
    return '$day.$month.$year $hour:$minute';
  }

  Widget _buildTeamLogo(String? logoUrl) {
    if (logoUrl == null || logoUrl.trim().isEmpty) {
      return const CircleAvatar(
        radius: 20,
        backgroundColor: kBrand,
        child: Icon(Icons.sports_soccer, size: 22, color: kText),
      );
    }
    return ClipOval(
      child: Image.network(
        logoUrl,
        width: 40,
        height: 40,
        fit: BoxFit.contain,
        errorBuilder: (context, error, stackTrace) {
          return const CircleAvatar(
            radius: 20,
            backgroundColor: kBrand,
            child: Icon(Icons.sports_soccer, size: 22, color: kText),
          );
        },
      ),
    );
  }

  Widget _buildLeagueLogo(String? logoUrl) {
    if (logoUrl == null || logoUrl.trim().isEmpty) {
      return const Icon(Icons.emoji_events, size: 20, color: kAccent);
    }
    return Image.network(
      logoUrl,
      width: 22,
      height: 22,
      fit: BoxFit.contain,
      errorBuilder: (context, error, stackTrace) {
        return const Icon(Icons.emoji_events, size: 20, color: kAccent);
      },
    );
  }

  Widget _buildMatchCard(Match match) {
    final isSelected = _selectedMatch?.id == match.id;
    final theme = Theme.of(context);

    return Card(
      elevation: isSelected ? 4 : 0,
      margin: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: BorderSide(
          color: isSelected ? kAccent : kBrand,
          width: isSelected ? 2 : 1,
        ),
      ),
      child: InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: () {
          setState(() {
            _selectedMatch = match;
          });
        },
        child: Padding(
          padding: const EdgeInsets.all(16.0),
          child: Column(
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  const Icon(
                    Icons.schedule,
                    size: 14,
                    color: kTextSecondary,
                  ),
                  const SizedBox(width: 6),
                  Text(
                    _formatDate(match.date),
                    style: theme.textTheme.bodyMedium?.copyWith(
                      color: kTextSecondary,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  if (_selectedLeague == null && match.leagueName.isNotEmpty) ...[
                    const SizedBox(width: 8),
                    const Text('•', style: TextStyle(color: kTextSecondary)),
                    const SizedBox(width: 8),
                    Flexible(
                      child: Text(
                        match.leagueName,
                        style: theme.textTheme.bodyMedium?.copyWith(
                          color: kAccent,
                          fontWeight: FontWeight.w600,
                        ),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                  ],
                ],
              ),
              const SizedBox(height: 14),
              Row(
                children: [
                  Expanded(
                    child: Column(
                      children: [
                        _buildTeamLogo(match.home.logo),
                        const SizedBox(height: 8),
                        Text(
                          match.home.name,
                          textAlign: TextAlign.center,
                          style: theme.textTheme.titleMedium?.copyWith(
                            fontWeight: FontWeight.w800,
                            color: kText,
                          ),
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ],
                    ),
                  ),
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 8.0),
                    child: Text(
                      'VS',
                      style: theme.textTheme.titleSmall?.copyWith(
                        color: kAccent,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ),
                  Expanded(
                    child: Column(
                      children: [
                        _buildTeamLogo(match.away.logo),
                        const SizedBox(height: 8),
                        Text(
                          match.away.name,
                          textAlign: TextAlign.center,
                          style: theme.textTheme.titleMedium?.copyWith(
                            fontWeight: FontWeight.w800,
                            color: kText,
                          ),
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  void _showAllLeaguesModal() {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      backgroundColor: kBackground,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (context) {
        return StatefulBuilder(
          builder: (BuildContext context, StateSetter setModalState) {
            String modalSearch = '';
            return DraggableScrollableSheet(
              initialChildSize: 0.85,
              minChildSize: 0.5,
              maxChildSize: 0.95,
              expand: false,
              builder: (context, scrollController) {
                return Column(
                  children: [
                    const SizedBox(height: 12),
                    Container(
                      width: 40,
                      height: 4,
                      decoration: BoxDecoration(
                        color: kBrand,
                        borderRadius: BorderRadius.circular(2),
                      ),
                    ),
                    const Padding(
                      padding: EdgeInsets.all(16.0),
                      child: Text(
                        'Lig Seçin',
                        style: TextStyle(
                          fontSize: 18,
                          fontWeight: FontWeight.w800,
                          color: kText,
                        ),
                      ),
                    ),
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 16.0, vertical: 8.0),
                      child: TextField(
                        onChanged: (val) {
                          setModalState(() {
                            modalSearch = val.trim().toLowerCase();
                          });
                        },
                        decoration: const InputDecoration(
                          hintText: 'Lig veya ülke ara...',
                          prefixIcon: Icon(Icons.search, color: kTextSecondary),
                        ),
                      ),
                    ),
                    Expanded(
                      child: ListView(
                        controller: scrollController,
                        padding: const EdgeInsets.all(16),
                        children: [
                          if (_favoriteSlugs.isNotEmpty) ...[
                            const Text(
                              'Favori Ligler',
                              style: TextStyle(
                                fontSize: 14,
                                fontWeight: FontWeight.w800,
                                color: kAccent,
                              ),
                            ),
                            const SizedBox(height: 8),
                            ..._allLeagues
                                .where((l) => _favoriteSlugs.contains(l.slug))
                                .where((l) =>
                                    modalSearch.isEmpty ||
                                    l.name.toLowerCase().contains(modalSearch) ||
                                    l.country.toLowerCase().contains(modalSearch))
                                .map((l) => _buildLeagueListTile(l, setModalState)),
                            const Divider(height: 24, color: kBrand),
                          ],
                          const Text(
                            'Tüm Ligler',
                            style: TextStyle(
                              fontSize: 14,
                              fontWeight: FontWeight.w800,
                              color: kTextSecondary,
                            ),
                          ),
                          const SizedBox(height: 8),
                          ..._allLeagues
                              .where((l) =>
                                  modalSearch.isEmpty ||
                                  l.name.toLowerCase().contains(modalSearch) ||
                                  l.country.toLowerCase().contains(modalSearch))
                              .map((l) => _buildLeagueListTile(l, setModalState)),
                        ],
                      ),
                    ),
                  ],
                );
              },
            );
          },
        );
      },
    );
  }

  Widget _buildLeagueListTile(League league, StateSetter setModalState) {
    final isFav = _favoriteSlugs.contains(league.slug);
    return ListTile(
      leading: league.flagUrl != null
          ? Image.network(league.flagUrl!, width: 24, height: 16, fit: BoxFit.cover,
              errorBuilder: (_, __, ___) => const Icon(Icons.public, size: 20, color: kTextSecondary))
          : const Icon(Icons.public, size: 20, color: kTextSecondary),
      title: Text(
        league.name,
        style: const TextStyle(fontWeight: FontWeight.w600, color: kText),
      ),
      subtitle: Text(
        league.country,
        style: const TextStyle(fontSize: 12, color: kTextSecondary),
      ),
      trailing: IconButton(
        icon: Icon(
          isFav ? Icons.star : Icons.star_border,
          color: isFav ? kAccent : kTextSecondary,
        ),
        onPressed: () async {
          List<String> newFavs = List.from(_favoriteSlugs);
          if (isFav) {
            newFavs.remove(league.slug);
          } else {
            newFavs.add(league.slug);
          }
          await AppStorage.instance.setFavorites(newFavs);
          setModalState(() {
            _favoriteSlugs = newFavs;
          });
          setState(() {
            _favoriteSlugs = newFavs;
          });
        },
      ),
      onTap: () {
        Navigator.pop(context);
        setState(() {
          _selectedLeague = league;
        });
        _loadMatches();
      },
    );
  }

  Widget _buildLeagueSelectorBar() {
    final popularSlugs = LeagueCatalog.popular;
    final popularLeagues = _allLeagues.where((l) => popularSlugs.contains(l.slug)).toList();
    
    // Sıralama popular listesindeki sıraya göre
    popularLeagues.sort((a, b) {
      int indexA = popularSlugs.indexOf(a.slug);
      int indexB = popularSlugs.indexOf(b.slug);
      return indexA.compareTo(indexB);
    });

    return SizedBox(
      height: 52,
      child: ListView(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        children: [
          // 'Tüm ligler' butonu
          ActionChip(
            avatar: const Icon(Icons.list, size: 16, color: kAccent),
            label: const Text('Tüm ligler', style: TextStyle(fontWeight: FontWeight.w700)),
            backgroundColor: kSurface,
            side: const BorderSide(color: kBrand),
            onPressed: _showAllLeaguesModal,
          ),
          const SizedBox(width: 8),
          // 'Bugün' chip'i
          ChoiceChip(
            label: const Text('Bugün', style: TextStyle(fontWeight: FontWeight.w700)),
            selected: _selectedLeague == null,
            selectedColor: kAccent,
            backgroundColor: kSurface,
            labelStyle: TextStyle(color: _selectedLeague == null ? Colors.white : kText),
            side: const BorderSide(color: kBrand),
            onSelected: (selected) {
              if (selected) {
                setState(() {
                  _selectedLeague = null;
                });
                _loadMatches();
              }
            },
          ),
          const SizedBox(width: 8),
          // Favoriler ve popülerler
          ...popularLeagues.map((league) {
            final isSelected = _selectedLeague?.slug == league.slug;
            return Padding(
              padding: const EdgeInsets.only(right: 8.0),
              child: ChoiceChip(
                avatar: league.logo != null && league.logo!.isNotEmpty
                    ? _buildLeagueLogo(league.logo)
                    : (league.flagUrl != null
                        ? Image.network(league.flagUrl!, width: 16, height: 12, fit: BoxFit.cover,
                            errorBuilder: (_, __, ___) => const Icon(Icons.sports_soccer, size: 16))
                        : const Icon(Icons.sports_soccer, size: 16)),
                label: Text(league.name, style: const TextStyle(fontWeight: FontWeight.w700)),
                selected: isSelected,
                selectedColor: kAccent,
                backgroundColor: kSurface,
                labelStyle: TextStyle(color: isSelected ? Colors.white : kText),
                side: const BorderSide(color: kBrand),
                onSelected: (selected) {
                  if (selected) {
                    setState(() {
                      _selectedLeague = league;
                    });
                    _loadMatches();
                  }
                },
              ),
            );
          }),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Maç Analizi', style: TextStyle(fontWeight: FontWeight.w800)),
        actions: [
          IconButton(
            tooltip: 'Yenile',
            icon: const Icon(Icons.refresh),
            onPressed: _loadMatches,
          ),
          IconButton(
            tooltip: 'Geçmiş Analizler',
            icon: const Icon(Icons.history),
            onPressed: () {
              Navigator.of(context).push(
                MaterialPageRoute(builder: (_) => const HistoryScreen()),
              );
            },
          ),
          IconButton(
            tooltip: 'Ayarlar',
            icon: const Icon(Icons.settings),
            onPressed: () async {
              await Navigator.of(context).push(
                MaterialPageRoute(builder: (_) => const SettingsScreen()),
              );
              _refreshFavorites();
            },
          ),
        ],
      ),
      body: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 720),
          child: Column(
            children: [
              if (!_isLoadingLeagues) _buildLeagueSelectorBar(),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16.0, vertical: 8.0),
                child: TextField(
                  controller: _searchController,
                  decoration: const InputDecoration(
                    hintText: 'Takım veya lig adı ile ara...',
                    prefixIcon: Icon(Icons.search, color: kTextSecondary),
                  ),
                ),
              ),
              Expanded(
                child: _isLoadingLeagues
                    ? const Center(child: CircularProgressIndicator(color: kAccent))
                    : FutureBuilder<List<Match>>(
                        future: _matchesFuture,
                        builder: (context, snapshot) {
                          if (snapshot.connectionState == ConnectionState.waiting) {
                            return const Center(
                              child: CircularProgressIndicator(color: kAccent),
                            );
                          }

                          if (snapshot.hasError) {
                            return Center(
                              child: Padding(
                                padding: const EdgeInsets.all(24.0),
                                child: Column(
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  children: [
                                    const Icon(
                                      Icons.error_outline,
                                      size: 48,
                                      color: kDanger,
                                    ),
                                    const SizedBox(height: 16),
                                    Text(
                                      'Maç verileri yüklenirken bir sorun oluştu.',
                                      textAlign: TextAlign.center,
                                      style: Theme.of(context).textTheme.bodyLarge?.copyWith(color: kText),
                                    ),
                                    const SizedBox(height: 16),
                                    FilledButton.icon(
                                      onPressed: _loadMatches,
                                      icon: const Icon(Icons.refresh),
                                      label: const Text('Tekrar dene'),
                                    ),
                                  ],
                                ),
                              ),
                            );
                          }

                          var matches = snapshot.data ?? [];

                          // Arama filtreleme
                          if (_searchQuery.isNotEmpty) {
                            matches = matches.where((m) {
                              final homeMatch = m.home.name.toLowerCase().contains(_searchQuery);
                              final awayMatch = m.away.name.toLowerCase().contains(_searchQuery);
                              final leagueMatch = m.leagueName.toLowerCase().contains(_searchQuery);
                              return homeMatch || awayMatch || leagueMatch;
                            }).toList();
                          }

                          if (matches.isEmpty) {
                            return Center(
                              child: Padding(
                                padding: const EdgeInsets.all(24.0),
                                child: Column(
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  children: [
                                    const Icon(
                                      Icons.event_busy,
                                      size: 48,
                                      color: kTextSecondary,
                                    ),
                                    const SizedBox(height: 16),
                                    Text(
                                      _selectedLeague == null
                                          ? 'Bugün oynanacak maç bulunamadı.'
                                          : 'Bu ligde yaklaşan maç bulunamadı.',
                                      textAlign: TextAlign.center,
                                      style: Theme.of(context).textTheme.bodyLarge?.copyWith(color: kTextSecondary),
                                    ),
                                    const SizedBox(height: 16),
                                    FilledButton.icon(
                                      onPressed: _loadMatches,
                                      icon: const Icon(Icons.refresh),
                                      label: const Text('Yenile'),
                                    ),
                                  ],
                                ),
                              ),
                            );
                          }

                          // 'Bugün' görünümünde gruplama kuralı:
                          // Süper Lig (tur.1) EN ÜSTTE, sonra favori ligler, sonra Türkiye, Uluslararası, diğer ülkeler alfabetik.
                          if (_selectedLeague == null && _searchQuery.isEmpty) {
                            final Map<String, List<Match>> grouped = {};
                            final List<String> sectionOrder = [];

                            // Özel sıralama anahtarları ekleyelim
                            void addMatchToGroup(String key, Match m) {
                              if (!grouped.containsKey(key)) {
                                grouped[key] = [];
                                sectionOrder.add(key);
                              }
                              grouped[key]!.add(m);
                            }

                            // Süper Lig
                            final superLigMatches = matches.where((m) => m.leagueSlug == 'tur.1').toList();
                            if (superLigMatches.isNotEmpty) {
                              grouped['Süper Lig'] = superLigMatches;
                              sectionOrder.add('Süper Lig');
                            }

                            // Favori ligler
                            for (final favSlug in _favoriteSlugs) {
                              if (favSlug == 'tur.1') continue;
                              final favMatches = matches.where((m) => m.leagueSlug == favSlug).toList();
                              if (favMatches.isNotEmpty) {
                                final leagueObj = _allLeagues.firstWhere(
                                  (l) => l.slug == favSlug,
                                  orElse: () => League(slug: favSlug, name: favSlug),
                                );
                                addMatchToGroup(leagueObj.name, favMatches.first); // Basitçe lig adına göre
                                // Tüm eşleşmeleri eklemek için:
                                grouped[leagueObj.name] = favMatches;
                              }
                            }

                            // Diğerlerini ülke / lige göre topla
                            // Ülke sıralaması: Türkiye (tur), Uluslararası, Diğerleri alfabetik
                            final List<Match> remaining = matches.where((m) {
                              if (m.leagueSlug == 'tur.1') return false;
                              if (_favoriteSlugs.contains(m.leagueSlug)) return false;
                              return true;
                            }).toList();

                            // Lig slug'larına göre grupla
                            final Map<String, List<Match>> leagueGroups = {};
                            for (var m in remaining) {
                              final lSlug = m.leagueSlug.isNotEmpty ? m.leagueSlug : 'other';
                              leagueGroups.putIfAbsent(lSlug, () => []).add(m);
                            }

                            // Sıralama: Türkiye ligleri (tur.), Uluslararası, Diğer
                            final sortedSlugs = leagueGroups.keys.toList()..sort((a, b) {
                              if (a.startsWith('tur')) return -1;
                              if (b.startsWith('tur')) return 1;
                              if (a.contains('uefa') || a.contains('fifa')) return -1;
                              if (b.contains('uefa') || b.contains('fifa')) return 1;
                              return a.compareTo(b);
                            });

                            return RefreshIndicator(
                              color: kAccent,
                              onRefresh: () async => _loadMatches(),
                              child: ListView(
                                padding: const EdgeInsets.only(top: 8, bottom: 16),
                                children: [
                                  if (superLigMatches.isNotEmpty) ...[
                                    _buildSectionHeader('Süper Lig'),
                                    ...superLigMatches.map((m) => _buildMatchCard(m)),
                                  ],
                                  ...sortedSlugs.map((slug) {
                                    final list = leagueGroups[slug]!;
                                    final leagueName = list.first.leagueName.isNotEmpty ? list.first.leagueName : slug;
                                    return Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: [
                                        _buildSectionHeader(leagueName),
                                        ...list.map((m) => _buildMatchCard(m)),
                                      ],
                                    );
                                  }),
                                ],
                              ),
                            );
                          }

                          return RefreshIndicator(
                            color: kAccent,
                            onRefresh: () async => _loadMatches(),
                            child: ListView.builder(
                              padding: const EdgeInsets.only(top: 8, bottom: 16),
                              itemCount: matches.length,
                              itemBuilder: (context, index) {
                                final match = matches[index];
                                return _buildMatchCard(match);
                              },
                            ),
                          );
                        },
                      ),
              ),
            ],
          ),
        ),
      ),
      bottomNavigationBar: Center(
        heightFactor: 1.0,
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 720),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16.0, vertical: 8.0),
                child: SizedBox(
                  width: double.infinity,
                  height: 50,
                  child: FilledButton.icon(
                    onPressed: _selectedMatch == null
                        ? null
                        : () {
                            Navigator.of(context).push(
                              MaterialPageRoute(
                                builder: (_) =>
                                    AnalysisScreen(match: _selectedMatch!),
                              ),
                            );
                          },
                    icon: const Icon(Icons.auto_awesome),
                    label: const Text(
                      'Analiz Et',
                      style: TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ),
                ),
              ),
              const AppFooter(),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildSectionHeader(String title) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 16, 20, 8),
      child: Text(
        title,
        style: const TextStyle(
          fontSize: 15,
          fontWeight: FontWeight.w800,
          color: kAccent,
        ),
      ),
    );
  }
}
