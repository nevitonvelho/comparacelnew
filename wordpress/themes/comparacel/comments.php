<?php
defined('ABSPATH') || exit;
if (post_password_required()) return; ?>
<section id="comments" class="block comments"><h2>Comentários</h2>
<?php if (have_comments()) { echo '<ol class="comment-list">'; wp_list_comments(['style' => 'ol', 'short_ping' => true, 'avatar_size' => 40]); echo '</ol>'; the_comments_pagination(); }
comment_form(['title_reply' => 'Deixe um comentário', 'label_submit' => 'Publicar comentário']); ?></section>
