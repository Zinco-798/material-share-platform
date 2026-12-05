package com.ouya.share.mapper;

import com.ouya.share.domain.Material;
import org.apache.ibatis.annotations.Insert;
import org.apache.ibatis.annotations.Options;
import org.apache.ibatis.annotations.Param;
import org.apache.ibatis.annotations.Select;
import org.apache.ibatis.annotations.Update;

import java.util.List;

public interface MaterialMapper {

    String COLS = "m.id, m.title, m.description, m.category_id, c.name AS category_name, m.tags, m.course, "
            + "m.file_name, m.object_key, m.file_size, m.content_type, m.uploader_id, u.real_name AS uploader_name, "
            + "m.status, m.audit_remark, m.view_count, m.download_count, m.created_at, m.audited_at, m.file_hash ";

    String JOINS = " FROM material m LEFT JOIN category c ON c.id = m.category_id "
            + "LEFT JOIN sys_user u ON u.id = m.uploader_id ";

    String WHERE = """
            <where>
              <if test="status != null and status != ''"> AND m.status = #{status} </if>
              <if test="categoryId != null"> AND m.category_id = #{categoryId} </if>
              <if test="uploaderId != null"> AND m.uploader_id = #{uploaderId} </if>
              <if test="keyword != null and keyword != ''">
                AND (m.title LIKE CONCAT('%', #{keyword}, '%')
                     OR m.tags LIKE CONCAT('%', #{keyword}, '%')
                     OR m.course LIKE CONCAT('%', #{keyword}, '%'))
              </if>
            </where>
            """;

    @Select("<script>SELECT " + COLS + JOINS + WHERE
            + " ORDER BY m.id DESC LIMIT #{offset}, #{size} </script>")
    List<Material> search(@Param("status") String status,
                          @Param("categoryId") Long categoryId,
                          @Param("uploaderId") Long uploaderId,
                          @Param("keyword") String keyword,
                          @Param("offset") int offset,
                          @Param("size") int size);

    @Select("<script>SELECT COUNT(*) " + JOINS + WHERE + "</script>")
    int count(@Param("status") String status,
              @Param("categoryId") Long categoryId,
              @Param("uploaderId") Long uploaderId,
              @Param("keyword") String keyword);

    @Select("SELECT " + COLS + JOINS + " WHERE m.id = #{id}")
    Material findById(@Param("id") Long id);

    @Select("SELECT " + COLS + JOINS + " WHERE m.id IN (${ids}) ORDER BY m.id DESC")
    List<Material> findByIds(@Param("ids") String ids);

    @Insert("INSERT INTO material (title, description, category_id, tags, course, file_name, object_key, "
            + "file_size, content_type, uploader_id, status, view_count, download_count, created_at, file_hash) "
            + "VALUES (#{title}, #{description}, #{categoryId}, #{tags}, #{course}, #{fileName}, #{objectKey}, "
            + "#{fileSize}, #{contentType}, #{uploaderId}, 'PENDING', 0, 0, NOW(), #{fileHash})")
    @Options(useGeneratedKeys = true, keyProperty = "id")
    int insert(Material material);

    @Update("UPDATE material SET status = #{status}, audit_remark = #{remark}, audited_at = NOW() "
          + "WHERE id = #{id}")
    int updateAudit(@Param("id") Long id,
                    @Param("status") String status,
                    @Param("remark") String remark);

    @Update("UPDATE material SET view_count = view_count + #{delta} WHERE id = #{id}")
    int addViewCount(@Param("id") Long id, @Param("delta") int delta);

    @Update("UPDATE material SET download_count = download_count + 1 WHERE id = #{id}")
    int addDownloadCount(@Param("id") Long id);

    @Select("SELECT COUNT(*) FROM material WHERE status = #{status}")
    int countByStatus(@Param("status") String status);
}
