import { createContext, useContext, useState } from 'react';
import {
  FormattingToolbar, FormattingToolbarController, getFormattingToolbarItems, useBlockNoteEditor, useComponentsContext,
  useEditorState,
} from '@blocknote/react';
import { Crop } from 'lucide-react';
import { ImageEditor } from '../../../shared/components/ImageEditor';
import { BODY_PRESETS } from '../../../shared/lib/imagePresets';

/* Botão "Cortar e girar" na barra que aparece ao clicar numa imagem do texto (bloco de imagem padrão do
 * BlockNote). Antes, a imagem do corpo só trocava de arquivo ou de largura; cortar era só nas capas.
 *
 * O editor de imagem fica FORA da barra: abrir o editor tira o foco do texto, o BlockNote esconde a barra, e o que
 * estivesse dentro dela sumiria junto. A barra só avisa, pelo contexto, qual imagem abrir. */

type Target = { id: string; url: string };
const OpenCrop = createContext<(t: Target) => void>(() => undefined);

function ImageCropButton() {
  const Components = useComponentsContext()!;
  const editor = useBlockNoteEditor();
  const open = useContext(OpenCrop);
  const target = useEditorState({
    editor,
    selector: ({ editor: e }) => {
      const blocks = e.getSelection()?.blocks ?? [e.getTextCursorPosition().block];
      const b = blocks.length === 1 ? (blocks[0] as { id: string; type: string; props: { url?: string } }) : undefined;
      return b && b.type === 'image' && b.props.url ? { id: b.id, url: b.props.url } : undefined;
    },
  });
  if (!target) return null;
  return (
    <Components.FormattingToolbar.Button
      className="bn-button"
      label="Cortar e girar"
      mainTooltip="Cortar e girar a imagem"
      icon={<Crop size={16} />}
      onClick={() => open(target)}
    />
  );
}

function ToolbarWithCrop() {
  return (
    <FormattingToolbar>
      {...getFormattingToolbarItems()}
      <ImageCropButton key="imageCropButton" />
    </FormattingToolbar>
  );
}

/** A barra de formatação padrão com o botão de cortar imagem no fim. Use dentro do BlockNoteView com `formattingToolbar={false}`. */
export function FormattingToolbarWithCrop() {
  const editor = useBlockNoteEditor();
  const [editing, setEditing] = useState<Target | null>(null);
  return (
    <OpenCrop.Provider value={setEditing}>
      <FormattingToolbarController formattingToolbar={ToolbarWithCrop} />
      {editing && (
        <ImageEditor
          source={editing.url}
          mode="edit"
          title="Imagem do texto"
          presets={BODY_PRESETS}
          onClose={() => setEditing(null)}
          onDone={({ url }) => {
            const block = editor.getBlock(editing.id);
            if (block) editor.updateBlock(block, { props: { url } } as never);
            setEditing(null);
          }}
        />
      )}
    </OpenCrop.Provider>
  );
}
