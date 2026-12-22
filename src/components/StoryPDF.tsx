import { Document, Page, Text, View, StyleSheet, pdf } from '@react-pdf/renderer';
import type { Character, Story, StoryMessage } from '../types';

const styles = StyleSheet.create({
  page: {
    paddingTop: 54,
    paddingBottom: 54,
    paddingHorizontal: 56,
    backgroundColor: '#faf6ee',
    color: '#1e1a16',
    fontFamily: 'Times-Roman',
  },
  kicker: {
    fontSize: 9,
    letterSpacing: 1.5,
    textTransform: 'uppercase',
    color: '#9c562c',
    marginBottom: 8,
  },
  title: {
    fontSize: 24,
    fontFamily: 'Times-Bold',
    color: '#142822',
    marginBottom: 8,
  },
  meta: {
    fontSize: 10,
    color: '#615549',
    marginBottom: 14,
  },
  questBox: {
    borderLeftWidth: 2,
    borderLeftColor: '#b46a3c',
    paddingLeft: 10,
    marginBottom: 20,
  },
  questText: {
    fontSize: 10.5,
    fontFamily: 'Times-Italic',
    color: '#4a4138',
    lineHeight: 1.45,
  },
  castHeading: {
    fontSize: 11,
    fontFamily: 'Times-Bold',
    color: '#142822',
    marginBottom: 6,
    marginTop: 8,
  },
  castItem: {
    fontSize: 9.5,
    color: '#4a4138',
    marginBottom: 3,
  },
  divider: {
    borderBottomWidth: 0.75,
    borderBottomColor: '#d8cbb2',
    marginVertical: 14,
  },
  chapterHeader: {
    fontSize: 9.5,
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: '#9c562c',
    marginTop: 12,
    marginBottom: 6,
  },
  narratorText: {
    fontSize: 11,
    lineHeight: 1.55,
    color: '#1e1a16',
    marginBottom: 10,
  },
  actionWrap: {
    borderLeftWidth: 1.5,
    borderLeftColor: '#26473d',
    paddingLeft: 10,
    marginBottom: 10,
  },
  actionAuthor: {
    fontSize: 9,
    fontFamily: 'Times-Bold',
    color: '#142822',
    marginBottom: 2,
  },
  actionText: {
    fontSize: 10.5,
    fontFamily: 'Times-Italic',
    lineHeight: 1.45,
    color: '#4a4138',
  },
  footer: {
    position: 'absolute',
    bottom: 28,
    left: 56,
    right: 56,
    fontSize: 8.5,
    color: '#786b5e',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
});

export interface StoryExportData {
  mode: 'full' | 'narration';
  story: Story;
  characters: Character[];
  messages: StoryMessage[];
}

function StoryBookDocument({ data }: { data: StoryExportData }) {
  const { story, characters, messages, mode } = data;
  let lastChapter = 0;

  return (
    <Document title={story.title} author="Eventfy">
      <Page size="A4" style={styles.page}>
        <Text style={styles.kicker}>
          Eventfy Edition · {mode === 'narration' ? 'Narration Only' : 'Complete Transcript'}
        </Text>
        <Text style={styles.title}>{story.title}</Text>
        <Text style={styles.meta}>
          {story.tone} · Hosted by {story.hostName} · Status: {story.status}
        </Text>
        <View style={styles.questBox}>
          <Text style={styles.questText}>{story.mainQuest}</Text>
        </View>

        {characters.length > 0 && (
          <View>
            <Text style={styles.castHeading}>Cast of Authors</Text>
            {characters.map((c) => (
              <Text key={c.id} style={styles.castItem}>
                {c.name} — {c.ancestry} {c.roleClass}
                {c.motivation ? ` (${c.motivation})` : ''}
              </Text>
            ))}
          </View>
        )}

        <View style={styles.divider} />

        {messages.map((msg) => {
          const showChapter = msg.chapter !== lastChapter;
          lastChapter = msg.chapter;
          return (
            <View key={msg.id} wrap={false}>
              {showChapter && (
                <Text style={styles.chapterHeader}>
                  {msg.isFinale ? 'Finale' : `Chapter ${msg.chapter}`}
                </Text>
              )}
              {msg.role === 'narrator' ? (
                <Text style={styles.narratorText}>{msg.content}</Text>
              ) : (
                <View style={styles.actionWrap}>
                  <Text style={styles.actionAuthor}>{msg.characterName}</Text>
                  <Text style={styles.actionText}>{msg.content}</Text>
                </View>
              )}
            </View>
          );
        })}

        <View style={styles.footer} fixed>
          <Text>{story.title}</Text>
          <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

export async function downloadStoryPdf(data: StoryExportData): Promise<void> {
  const blob = await pdf(<StoryBookDocument data={data} />).toBlob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const slug = data.story.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'eventfy-story';
  a.href = url;
  a.download = `${slug}-${data.mode === 'narration' ? 'narration' : 'transcript'}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
